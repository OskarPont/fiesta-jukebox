import { accounts } from './accounts.js';
import path from 'node:path';
import fs from 'node:fs/promises';
import { randomInt } from 'node:crypto';
import Fastify, { LogController } from 'fastify';
import cookie from '@fastify/cookie';
import files from '@fastify/static';
import { writeJsonAtomic } from './store.js';
import { createApp } from './server.js';
import { ADMIN_COOKIE, cookieOpts, makeAdminCookie, originAllowed } from './auth.js';
import { Mutex, WindowLimiter, hmac, randPin } from './util.js';
import { tr, reqLang } from './i18n.js';
import { securityHeaders } from './sse.js';

const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
export const generateCode = () => Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join('');
export const validCode = code => typeof code === 'string' && /^[abcdefghjkmnpqrstuvwxyz23456789]{6}$/i.test(code);
export const hostKey = (secret, code) => hmac(secret, 'host:' + code.toLowerCase());

export function tenantConfig(cfg, code) {
  if (!validCode(code)) throw new Error('Código no válido');
  code = code.toLowerCase();
  const suffix = '/p/' + code;
  return { ...cfg, BASE_PATH: cfg.BASE_PATH + suffix, PUBLIC_URL: cfg.PUBLIC_URL + suffix,
    REDIRECT_URI: cfg.PUBLIC_URL + '/conectar/',
    DATA_DIR: path.join(cfg.DATA_DIR, 'parties', code), ADMIN_KEY: hostKey(cfg.COOKIE_SECRET, code),
    COOKIE_SECRET: hmac(cfg.COOKIE_SECRET, 'tenant:' + code) };
}

/** Devuelve el servidor público, el mapa de fiestas activas y close() para cerrar todo. */
export async function createPublicApp(cfg, { logger = false, logStream, mail, providers, now } = {}) {
  if (cfg.ACCOUNTS) cfg = { ...cfg, DATA_DIR: path.join(cfg.DATA_DIR, 'accounts-v1') };
  const app = Fastify({ logger: logger ? { level: 'warn', stream: logStream } : false, logController: new LogController({ disableRequestLogging: true }), trustProxy: cfg.TRUST_PROXY, bodyLimit: 16384 });
  const tenants = new Map();
  const base = cfg.BASE_PATH;
  const prefix = base + '/p/';
  const dir = path.join(cfg.DATA_DIR, 'parties');
  const lock = new Mutex();
  const creates = new WindowLimiter({ max: 5, windowMs: 600000 });
  const lookups = new WindowLimiter({ max: 20, windowMs: 60000 });
  const gc = setInterval(() => { creates.prune(); lookups.prune(); }, 600000).unref();
  app.addHook('preClose', async () => { for (const t of tenants.values()) { t.engine.stop(); t.hub.close(); t.spotify.relay.close(); } });
  app.addHook('onClose', async () => {
    clearInterval(gc);
    await Promise.all([...tenants.values()].map(t => t.app.close()));
  });
  // Un PIN activo no debe abrir otra fiesta, incluso tras regenerarlo.
  function newPin() {
    const used = new Set([...tenants.values()].filter(t => t.party.active).map(t => t.store.state.party.pin));
    if (used.size >= 10000) throw new Error('No quedan PIN disponibles');
    let pin;
    do { pin = randPin(); } while (used.has(pin));
    return pin;
  }
  await fs.mkdir(dir, { recursive: true, mode: 0o700 });
  await app.register(cookie);
  const auth = cfg.ACCOUNTS ? accounts(app, cfg, { mail, providers, now, remove: code => lock.run(async () => {
    if (!validCode(code)) throw new Error('Invalid workspace');
    const t = tenants.get(code);
    tenants.delete(code);
    if (t) await t.app.close();
    await fs.rm(path.join(dir, code), { recursive: true, force: true });
  }) }) : null;
  async function load(code, fresh) {
    const tc = tenantConfig(cfg, code);
    // registro solo a partir de «warn»: errores sí, peticiones e IPs no
    const tenant = await createApp(tc, { newPin, logger, relay: true, accounts: auth, code });
    try {
      await tenant.app.ready();
      if (fresh) writeJsonAtomic(path.join(tc.DATA_DIR, 'tenant.json'), { createdAt: Date.now() });
      tenant.engine.start();
      tenants.set(code, tenant);
      return tc;
    } catch (e) { await tenant.app.close(); throw e; }
  }

  try {
    await auth?.resumeDeletes();
    for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name !== entry.name.toLowerCase() || !validCode(entry.name)) continue;
      try { await fs.access(path.join(dir, entry.name, 'tenant.json')); }
      catch (e) { if (e.code === 'ENOENT') continue; throw e; }
      if (!auth || auth.owned(entry.name)) await load(entry.name, false);
    }
  } catch (e) { await app.close(); throw e; }

  app.addHook('onRequest', async (req, reply) => {
    reply.headers(securityHeaders(true));
    if (req.url.startsWith(base + '/api/')) reply.header('Cache-Control', 'no-store');
  });
  function fail(req, reply, status, error, key) {
    return reply.code(status).send({ error, message: tr(reqLang(req), key) });
  }
  function limited(limiter, req, reply) {
    if (limiter.allowed(req.ip)) { limiter.hit(req.ip); return false; }
    fail(req, reply, 429, 'rate_limited', 'public.limit');
    return true;
  }
  app.get(base + '/api/health', async () => ({ ok: true }));
  app.post(base + '/api/parties', { onRequest: async (req, reply) => {
    if (!originAllowed(cfg, req.headers.origin)) return fail(req, reply, 403, 'bad_origin', 'err.badOrigin');
    if (!/^application\/json/i.test(req.headers['content-type'] || '')) return fail(req, reply, 415, 'bad_content_type', 'err.jsonExpected');
  } }, async (req, reply) => {
    if (auth && (req.headers.origin !== cfg.ORIGIN || !auth.session(req))) return reply.code(401).send({error:'login'});
    return lock.run(async () => {
      const owner = auth?.session(req);
      if (auth && !owner) return reply.code(401).send({error:'login'});
      if (owner?.code) return { code: owner.code, url: tenantConfig(cfg, owner.code).PUBLIC_URL + '/admin/' };
      if (limited(creates, req, reply)) return reply;
      if (tenants.size >= (cfg.MAX_PARTIES ?? 200)) return fail(req, reply, 503, 'full', 'public.full');
      let code;
      // Reserva el directorio sin reutilizar datos de una creación interrumpida.
      for (;;) {
        code = generateCode();
        if (tenants.has(code) || auth?.pending(code)) continue;
        try { await fs.mkdir(path.join(dir, code)); break; }
        catch (e) { if (e.code !== 'EEXIST') throw e; }
      }
      const tc = await load(code, true);
      if (auth) {
        if (!auth.session(req) || !auth.assign(owner.id, code)) {
          const t = tenants.get(code);
          tenants.delete(code);
          await t.app.close();
          await fs.rm(tc.DATA_DIR, { recursive: true, force: true });
          return reply.code(401).send({error:'login'});
        }
        return { code, url: tc.PUBLIC_URL + '/admin/' };
      }
      reply.setCookie(ADMIN_COOKIE, makeAdminCookie(tc.COOKIE_SECRET), cookieOpts(tc, { maxAgeS: 30 * 86400 }));
      return { code, hostKey: tc.ADMIN_KEY, url: tc.PUBLIC_URL + '/admin/' };
    });
  });
  app.get(base + '/api/parties/:code', async (req, reply) => {
    if (limited(lookups, req, reply)) return reply;
    return tenants.has(req.params.code.toLowerCase()) ? { exists: true } : fail(req, reply, 404, 'no_party', 'public.missing');
  });
  async function dispatch(req, reply) {
    const code = req.params.code.toLowerCase();
    const tenant = tenants.get(code);
    if (!tenant) {
      if (req.params['*']?.startsWith('api/')) return fail(req, reply, 404, 'no_party', 'public.missing');
      return reply.code(404).type('text/plain; charset=utf-8').send(tr(reqLang(req), 'public.missing'));
    }
    if (auth) {
      const owner = auth.session(req);
      const route = req.params['*'] || '';
      if (/^(admin|pantalla)(\/|$)/.test(route) && owner?.code !== code) return reply.redirect(base + '/cuenta/');
      if (owner?.code === code) auth.track(req,reply,owner);
    }
    const url = req.raw.url; // se conserva la consulta original
    const canonical = prefix + code + url.slice(prefix.length).replace(/^[^/?]+/, '');
    if (canonical !== url && req.method === 'GET' && !req.params['*']?.startsWith('api/')) return reply.redirect(canonical);
    req.raw.url = canonical;
    reply.hijack();
    tenant.app.routing(req.raw, reply.raw);
  }
  for (const suffix of ['', '/*']) app.all(prefix + ':code' + suffix, { onRequest: dispatch }, () => {});
  await app.register(files, { root: path.join(cfg.PUBLIC_DIR, 'assets'), prefix: base + '/assets/' });
  app.get(base + '/api/access', async () => ({ accounts: !!auth }));
  if (auth) app.get(base + '/cuenta/', (_, reply) => reply.sendFile('cuenta/index.html', cfg.PUBLIC_DIR));
  app.get(base + '/icon.svg', (_, reply) => reply.sendFile('icon.svg', cfg.PUBLIC_DIR));
  app.get(base + '/conectar/', (_, reply) => reply.sendFile('conectar/index.html', cfg.PUBLIC_DIR));
  app.get(base + '/inicio/', (_, reply) => reply.sendFile('inicio/index.html', cfg.PUBLIC_DIR));
  if (base) app.get(base, (_, reply) => reply.redirect(base + '/inicio/'));
  app.get(base + '/', (_, reply) => reply.redirect(base + '/inicio/'));
  return { app, tenants, close: () => app.close() };
}

