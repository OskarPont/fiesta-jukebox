// La tele (#114): una página aparte, para navegadores antiguos, que solo mira. Se une a la cuenta del anfitrión
// con un código de 6 cifras. Su cookie no es una sesión: no abre el panel, la cuenta ni ninguna acción.
import path from 'node:path';
import { randomInt, randomUUID } from 'node:crypto';
import QRCode from 'qrcode';
import { cookieOpts } from './auth.js';
import { reqLang, tr } from './i18n.js';
import { invitationUrl, securityHeaders } from './sse.js';
import { WindowLimiter } from './util.js';

export const TV_DAYS = 30; // sin usarla; cada vez que se abre vuelven a empezar
export const CODE_MINUTES = 10;
const COOKIE = 'fiesta_tv';
const day = 86400000;
const files = new Set(['tv.js', 'tv.css', 'font.woff2']);
// las teles que se identifican como tales: LG, Samsung, Sony, Panasonic, Hisense, Android TV y Fire TV
const TELE = /smart-?tv|web0s|netcast|hbbtv|bravia|viera|vidaa|google ?tv|android ?tv|\baft[a-z]/i;

export const isTele = (req) => TELE.test(req.headers['user-agent'] || '');

export function installTv(app, cfg, { session, get, run, secret, hash, tenant, now }) {
  const base = cfg.BASE_PATH;
  const opts = cookieOpts(cfg, { maxAgeS: (TV_DAYS * day) / 1000 });
  const waiting = new Map(); // huella de la cookie → { code, until }: los códigos no se guardan en disco
  const streams = new Map();
  const made = new WindowLimiter({ max: 30, windowMs: 600000, now });
  const wrong = new WindowLimiter({ max: 10, windowMs: 600000, now });

  const digest = (req) => hash(req.cookies[COOKIE] || '');
  const linked = (req) =>
    get('SELECT t.id, t.expires, u.code FROM tvs t JOIN users u ON t.uid=u.id WHERE t.digest=? AND t.expires>?', digest(req), now());
  const fail = (req, reply, status, error, key) => reply.code(status).send({ error, message: tr(reqLang(req), key) });
  const own = { onRequest: async (req, reply) => {
    if (req.headers.origin !== cfg.ORIGIN || !/^application\/json/i.test(req.headers['content-type'] || '')) return fail(req, reply, 403, 'bad_origin', 'err.badOrigin');
  } };

  function prune() {
    for (const [key, entry] of waiting) if (entry.until <= now()) waiting.delete(key);
    run('DELETE FROM tvs WHERE expires<=?', now());
    for (const [res, id] of streams) if (!get('SELECT 1 FROM tvs WHERE id=?', id)) res.end();
    made.prune();
    wrong.prune();
  }
  function newCode() {
    const used = new Set([...waiting.values()].map((entry) => entry.code));
    let code;
    do { code = String(randomInt(1e6)).padStart(6, '0'); } while (used.has(code));
    return code;
  }

  /** La tele pregunta si ya está vinculada. Si no, recibe el código que tiene que enseñar. */
  app.post(base + '/api/tv', own, async (req, reply) => {
    const tv = linked(req);
    if (tv) {
      if (tv.expires - now() < (TV_DAYS - 1) * day) {
        run('UPDATE tvs SET expires=? WHERE id=?', now() + TV_DAYS * day, tv.id);
        reply.setCookie(COOKIE, req.cookies[COOKIE], opts);
      }
      return { linked: true };
    }
    let entry = waiting.get(digest(req));
    if (!entry || entry.until <= now()) {
      if (!made.allowed(req.ip) || waiting.size >= 1000) return fail(req, reply, 429, 'rate_limited', 'public.limit');
      made.hit(req.ip);
      const token = secret();
      entry = { code: newCode(), until: now() + CODE_MINUTES * 60000 };
      waiting.set(hash(token), entry);
      reply.setCookie(COOKIE, token, opts);
    }
    return { linked: false, code: entry.code };
  });

  /** El anfitrión escribe en su panel el código que enseña la tele. */
  app.post(base + '/api/tv/link', own, async (req, reply) => {
    const user = session(req);
    if (!user?.code) return fail(req, reply, 401, 'account_required', 'err.adminRequired');
    if (!wrong.allowed(user.id) || !wrong.allowed(req.ip)) return fail(req, reply, 429, 'rate_limited', 'public.limit');
    const code = typeof req.body?.code === 'string' ? req.body.code.replace(/\s/g, '') : '';
    const [key] = [...waiting].find(([, entry]) => entry.code === code && entry.until > now()) || [];
    if (!key) {
      wrong.hit(user.id);
      wrong.hit(req.ip);
      return fail(req, reply, 400, 'bad_code', 'tv.badCode');
    }
    waiting.delete(key);
    run('INSERT INTO tvs VALUES(?,?,?,?,?)', randomUUID(), key, user.id, now(), now() + TV_DAYS * day);
    return { ok: true };
  });

  /** Lo que ve la tele: un hueco más en los avisos de la fiesta, con sus propios datos (forTv en sse.js). */
  app.get(base + '/api/tv/events', async (req, reply) => {
    const tv = linked(req);
    if (!tv) return fail(req, reply, 401, 'not_linked', 'tv.notLinked');
    const space = tenant(tv.code);
    if (!space) return fail(req, reply, 503, 'no_party', 'err.noPartyNow');
    streams.set(reply.raw, tv.id);
    reply.raw.once('close', () => streams.delete(reply.raw));
    space.hub.add(req, reply, { isTv: true }, securityHeaders(true));
  });

  app.get(base + '/api/tv/qr.svg', async (req, reply) => {
    const tv = linked(req);
    if (!tv) return fail(req, reply, 401, 'not_linked', 'tv.notLinked');
    const space = tenant(tv.code);
    if (!space?.party.active) return fail(req, reply, 404, 'no_party', 'err.noActiveParty');
    const svg = await QRCode.toString(invitationUrl(space.ctx.config, space.store.state.party) + '/', { type: 'svg', margin: 1, errorCorrectionLevel: 'M' });
    return reply.type('image/svg+xml').send(svg);
  });

  const root = path.join(cfg.PUBLIC_DIR, 'tv');
  // se teclea con el mando: vale sin la barra final
  app.get(base + '/tv', (_, reply) => reply.redirect(base + '/tv/'));
  app.get(base + '/tv/', (_, reply) => reply.sendFile('index.html', root));
  app.get(base + '/tv/:file', (req, reply) => (files.has(req.params.file) ? reply.sendFile(req.params.file, root) : reply.callNotFound()));

  return { prune };
}
