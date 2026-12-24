import { accounts } from './accounts.js';
import path from 'node:path';
import fs from 'node:fs/promises';
import { randomInt } from 'node:crypto';
import Fastify, { LogController } from 'fastify';
import cookie from '@fastify/cookie';
import files from '@fastify/static';
import { writeJsonAtomic } from './store.js';
import { createApp } from './server.js';
import { GUEST_COOKIE, ADMIN_COOKIE, cookieOpts, makeAdminCookie, originAllowed, verifyAdminCookie } from './auth.js';
import { Mutex, WindowLimiter, hmac, randPin, safeEqual } from './util.js';
import { Stats } from './stats.js';
import { tr, reqLang } from './i18n.js';
import { securityHeaders } from './sse.js';
import { isTele } from './tv.js';

const STATS_COOKIE = 'fiesta_stats';
const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
export const generateCode = () => Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join('');
export const validCode = code => typeof code === 'string' && /^[abcdefghjkmnpqrstuvwxyz23456789]{6}$/i.test(code);
export const hostKey = (secret, code) => hmac(secret, 'host:' + code.toLowerCase());

export function tenantConfig(cfg, code) {
  if (!validCode(code)) throw new Error('Código no válido');
  code = code.toLowerCase();
  const suffix = (cfg.ACCOUNTS ? '/w/' : '/p/') + code;
  return { ...cfg, BASE_PATH: cfg.BASE_PATH + suffix, PUBLIC_URL: cfg.PUBLIC_URL + suffix,
    REDIRECT_URI: cfg.PUBLIC_URL + '/conectar/',
    DATA_DIR: path.join(cfg.DATA_DIR, 'parties', code), ADMIN_KEY: hostKey(cfg.COOKIE_SECRET, code),
    COOKIE_SECRET: hmac(cfg.COOKIE_SECRET, 'tenant:' + code) };
}

/** Devuelve el servidor público, el mapa de fiestas activas y close() para cerrar todo. */
export async function createPublicApp(cfg, { logger = false, logStream, mail, providers, now = Date.now } = {}) {
  if (cfg.ACCOUNTS) cfg = { ...cfg, DATA_DIR: path.join(cfg.DATA_DIR, 'accounts-v1') };
  const app = Fastify({ logger: logger ? { level: 'warn', stream: logStream } : false, logController: new LogController({ disableRequestLogging: true }), trustProxy: cfg.TRUST_PROXY, bodyLimit: 16384 });
  const tenants = new Map();
  const base = cfg.BASE_PATH;
  const prefix = base + '/p/';
  const dir = path.join(cfg.DATA_DIR, 'parties');
  const lock = new Mutex();
  const creates = new WindowLimiter({ max: 5, windowMs: 600000 });
  const lookups = new WindowLimiter({ max: 20, windowMs: 60000 });
  const keys = new WindowLimiter({ max: 5, windowMs: 60000 });
  const gc = setInterval(() => { creates.prune(); lookups.prune(); keys.prune(); expire(); }, 600000).unref();
  app.addHook('preClose', async () => { for (const t of tenants.values()) { t.engine.stop(); t.hub.close(); t.spotify.relay.close(); } });
  app.addHook('onClose', async () => {
    clearInterval(gc);
    await Promise.all([...tenants.values()].map(t => t.app.close()));
    stats.flush();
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
  const stats = new Stats(cfg.DATA_DIR, { now, onError: () => app.log.warn('Usage totals not saved. Check data directory permissions.') });
  await app.register(cookie);
  const auth = cfg.ACCOUNTS ? accounts(app, cfg, { mail, providers, now, tenant: code => tenants.get(code), remove: code => lock.run(async () => {
    if (!validCode(code)) throw new Error('Invalid workspace');
    const t = tenants.get(code);
    if (t?.store.state.party?.code) auth.retire(t.store.state.party.code);
    tenants.delete(code);
    if (t) await t.app.close();
    await fs.rm(path.join(dir, code), { recursive: true, force: true });
  }) }) : null;
  function newEventCode() {
    let code;
    do { code = generateCode(); } while (!auth.reserve(code, 'event'));
    return code;
  }
  const room = () => [...tenants.values()].filter(t => t.party.active).length < (cfg.MAX_PARTIES ?? 200);
  /** Fiestas, nombres y cuentas que han cumplido su plazo. Un fallo no debe impedir los demás. */
  async function expire() {
    for (const t of tenants.values()) {
      try { t.expire(); }
      catch { app.log.warn('Expired party data not saved. Check data directory permissions.'); }
    }
    try { await auth?.expire(); }
    catch { app.log.warn('Expired accounts not deleted. Check data directory permissions.'); }
  }
  async function load(code, fresh) {
    const tc = tenantConfig(cfg, code);
    if (auth) tc.GUEST_ROOT = cfg.PUBLIC_URL + '/p/';
    // registro solo a partir de «warn»: errores sí, peticiones e IPs no
    const tenant = await createApp(tc, { newPin, logger, logStream, now, relay: true, accounts: auth, code, newEventCode, room, count: kind => stats.add(kind) });
    try {
      await tenant.app.ready();
      if (fresh) writeJsonAtomic(path.join(tc.DATA_DIR, 'tenant.json'), { createdAt: Date.now() });
      tenant.engine.start();
      tenants.set(code, tenant);
      return tc;
    } catch (e) { await tenant.app.close(); throw e; }
  }

  try {
    for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name !== entry.name.toLowerCase() || !validCode(entry.name)) continue;
      try { await fs.access(path.join(dir, entry.name, 'tenant.json')); }
      catch (e) { if (e.code === 'ENOENT') continue; throw e; }
      if (!auth || auth.owned(entry.name)) await load(entry.name, false);
    }
    await expire();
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
  const ownJson = { onRequest: async (req, reply) => {
    if (!originAllowed(cfg, req.headers.origin)) return fail(req, reply, 403, 'bad_origin', 'err.badOrigin');
    if (!/^application\/json/i.test(req.headers['content-type'] || '')) return fail(req, reply, 415, 'bad_content_type', 'err.jsonExpected');
  } };
  app.post(base + '/api/parties', ownJson, async (req, reply) => {
    if (auth && (req.headers.origin !== cfg.ORIGIN || !auth.session(req))) return reply.code(401).send({error:'login'});
    return lock.run(async () => {
      const owner = auth?.session(req);
      if (auth && !owner) return reply.code(401).send({error:'login'});
      const mine = owner?.code && { code: owner.code, url: cfg.PUBLIC_URL + '/panel/' };
      if (mine && tenants.has(owner.code)) return mine;
      if (limited(creates, req, reply)) return reply;
      if (tenants.size >= (cfg.MAX_HOSTS ?? 300)) return fail(req, reply, 429, 'full', 'public.hostsFull');
      // Su carpeta falta (una copia restaurada a medias): sin esto, /panel/ y /cuenta/ se mandarían la una a la otra sin fin.
      if (mine) { await load(owner.code, true); return mine; }
      let code;
      // Reserva el directorio sin reutilizar datos de una creación interrumpida.
      for (;;) {
        code = generateCode();
        if (tenants.has(code) || auth?.pending(code)) continue;
        if (auth && !auth.reserve(code, 'workspace')) continue;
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
        return { code, url: cfg.PUBLIC_URL + '/panel/' };
      }
      reply.setCookie(ADMIN_COOKIE, makeAdminCookie(tc.COOKIE_SECRET), cookieOpts(tc, { maxAgeS: 30 * 86400 }));
      return { code, hostKey: tc.ADMIN_KEY, url: tc.PUBLIC_URL + '/admin/' };
    });
  });
  function event(code) {
    for (const t of tenants.values()) {
      if (t.party.active && t.store.state.party.code === code) return t;
    }
  }
  function previousEvent(code) {
    for (const t of tenants.values()) {
      if (t.party.active && t.store.state.party.previousCodes?.includes(code)) return t;
    }
  }
  function missing(req, reply, code, json) {
    const ended = auth?.retired(code);
    const status = ended ? 410 : 404;
    const key = ended ? (previousEvent(code) ? 'public.changed' : 'public.ended') : 'public.missing';
    if (json) return fail(req, reply, status, ended ? 'party_ended' : 'no_party', key);
    if (ended && !req.params['*']) {
      const lang = reqLang(req);
      const title = tr(lang, key);
      const home = req.url.split('?')[0].endsWith('/') ? '../../unirse/' : '../unirse/';
      return reply.code(410).type('text/html').send(`<!doctype html>
<html lang="${lang}"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} · fiesta.</title>
<style>
body{margin:0;display:grid;place-items:center;min-height:100dvh;background:#1b0f0a;color:#fff4ef;font:700 1rem system-ui}
main{padding:2rem;max-width:34rem}strong{font-size:2rem;color:#ff8964}
h1{font-size:clamp(2rem,7vw,4rem);line-height:1.04;letter-spacing:-.04em}
a{display:inline-block;background:#fff4ef;color:#1b0f0a;padding:1rem 1.4rem;border-radius:4rem;text-decoration:none}
</style><main><strong>fiesta.</strong><h1>${title}</h1>
<a href="${home}">${tr(lang, 'public.another')}</a></main></html>`);
    }
    return reply.code(status).type('text/plain; charset=utf-8').send(tr(reqLang(req), key));
  }
  app.get(base + '/api/parties/:code', async (req, reply) => {
    const code = req.params.code.toLowerCase();
    if (auth && lookups.allowed(req.ip)) {
      if (event(code)) return { exists: true };
      if (auth.retired(code)) return missing(req, reply, code, true);
    }
    if (limited(lookups, req, reply)) return reply;
    return !auth && tenants.has(code) ? { exists: true } : missing(req, reply, code, true);
  });
  const privatePrefix = base + '/w/';
  if (auth) {
    app.get(base + '/panel/', async (req, reply) => {
      const owner = auth.session(req);
      if (!owner?.code || !tenants.has(owner.code)) return reply.redirect(base + '/cuenta/');
      const html = await fs.readFile(path.join(cfg.PUBLIC_DIR, 'admin/index.html'), 'utf8');
      return reply.type('text/html').send(html.replace('name="fiesta-base" content="../"',
        'name="fiesta-base" content="../w/' + owner.code + '/"'));
    });
  }
  async function dispatch(req, reply) {
    const code = req.params.code.toLowerCase();
    const url = req.raw.url;
    const host = auth && url.startsWith(privatePrefix);
    const guest = auth && !host;
    const route = req.params['*'] || '';
    let tenant = guest ? event(code) : tenants.get(code);
    if (guest) {
      // Only an existing member can continue using an invitation after rotation.
      const prior = !tenant && previousEvent(code);
      const member = (tenant || prior)?.party?.getGuest(req.cookies[GUEST_COOKIE]);
      if (prior && member) tenant = prior;
      if (!member && !lookups.allowed(req.ip)) return fail(req, reply, 429, 'rate_limited', 'public.limit');
      // A roomful of guests can all receive 410 at once. Count only unknown codes.
      if (!tenant && !auth.retired(code)) lookups.hit(req.ip);
    }
    if (!tenant) return missing(req, reply, code, route.startsWith('api/'));
    const root = host ? privatePrefix : prefix;
    const suffix = url.slice(root.length).replace(/^[^/?]+/, '');
    if (host) {
      const owner = auth.session(req);
      if (owner?.code !== code) {
        if (route.startsWith('api/')) return fail(req, reply, 401, 'account_required', 'err.adminRequired');
        return reply.redirect(base + '/cuenta/');
      }
      if (route === 'admin/' || route === 'admin') {
        return reply.redirect(base + '/panel/' + new URL(url, cfg.ORIGIN).search);
      }
      auth.track(req,reply,owner);
    }
    const canonical = root + code + suffix;
    if (canonical !== url && req.method === 'GET' && !route.startsWith('api/')) return reply.redirect(canonical);
    if (guest) {
      if (!suffix || suffix.startsWith('?')) return reply.redirect(prefix + code + '/' + suffix);
      if (/^(admin|pantalla)(\/|$)/.test(route)) return missing(req, reply, code, false);
      req.raw.invitation = code;
      req.raw.url = tenant.ctx.config.BASE_PATH + suffix;
    } else req.raw.url = canonical;
    reply.hijack();
    tenant.app.routing(req.raw, reply.raw);
  }
  for (const root of auth ? [prefix, privatePrefix] : [prefix]) {
    for (const suffix of ['', '/*']) app.all(root + ':code' + suffix, { onRequest: dispatch }, () => {});
  }
  await app.register(files, { root: path.join(cfg.PUBLIC_DIR, 'assets'), prefix: base + '/assets/' });
  app.get(base + '/api/access', async (req) => ({ accounts: !!auth, signedIn: !!auth?.session(req) }));
  app.get(base + '/api/privacy', async () => ({ accounts: !!auth, contact: cfg.PRIVACY_CONTACT || null, retentionDays: cfg.PRIVACY_RETENTION_DAYS || null, visitLogs: !cfg.PRIVACY_NO_VISIT_LOGS }));

  // Estadísticas: solo para quien tiene la clave del servidor. Cambiar la clave cierra las sesiones abiertas.
  const statsSecret = hmac(cfg.COOKIE_SECRET, 'stats:' + cfg.ADMIN_KEY);
  const knowsKey = req => !!cfg.ADMIN_KEY && verifyAdminCookie(statsSecret, req.cookies[STATS_COOKIE]);
  const usage = () => ({ today: stats.today(), days: stats.days });
  app.get(base + '/api/stats', async (req, reply) => knowsKey(req) ? usage() : fail(req, reply, 401, 'key_required', 'public.statsKey'));
  app.post(base + '/api/stats', ownJson, async (req, reply) => {
    if (limited(keys, req, reply)) return reply;
    const key = req.body?.key;
    if (typeof key !== 'string' || !cfg.ADMIN_KEY || !safeEqual(key, cfg.ADMIN_KEY)) return fail(req, reply, 401, 'bad_key', 'err.badKey');
    reply.setCookie(STATS_COOKIE, makeAdminCookie(statsSecret), cookieOpts(cfg, { maxAgeS: 30 * 86400 }));
    return usage();
  });
  // sin la clave se sirve la misma página, vacía y con el 401: es la que la pide
  app.get(base + '/estadisticas/', async (req, reply) => reply.code(knowsKey(req) ? 200 : 401).type('text/html; charset=utf-8')
    .header('Cache-Control', 'no-store').send(await fs.readFile(path.join(cfg.PUBLIC_DIR, 'estadisticas/index.html'), 'utf8')));
  app.get(base + '/estadisticas', (_, reply) => reply.redirect(base + '/estadisticas/'));
  app.get(base + '/privacidad/', (_, reply) => reply.sendFile('privacidad/index.html', cfg.PUBLIC_DIR));
  app.get(base + '/privacidad', (_, reply) => reply.redirect(base + '/privacidad/'));
  if (auth) app.get(base + '/cuenta/', (_, reply) => reply.sendFile('cuenta/index.html', cfg.PUBLIC_DIR));
  app.get(base + '/icon.svg', (_, reply) => reply.sendFile('icon.svg', cfg.PUBLIC_DIR));
  app.get(base + '/conectar/', (_, reply) => reply.sendFile('conectar/index.html', cfg.PUBLIC_DIR));
  // la portada no funciona en el navegador de una tele, y allí solo se va a poner la pantalla
  app.get(base + '/inicio/', (req, reply) => (auth && isTele(req) ? reply.redirect(base + '/tv/') : reply.sendFile('inicio/index.html', cfg.PUBLIC_DIR)));
  app.get(base + '/unirse/', (_, reply) => reply.sendFile('unirse/index.html', cfg.PUBLIC_DIR));
  // la tele enseña esta dirección sin la barra final, y así la teclea la gente
  app.get(base + '/unirse', (_, reply) => reply.redirect(base + '/unirse/'));
  if (base) app.get(base, (_, reply) => reply.redirect(base + '/inicio/'));
  app.get(base + '/', (_, reply) => reply.redirect(base + '/inicio/'));
  return { app, tenants, expire, close: () => app.close() };
}

