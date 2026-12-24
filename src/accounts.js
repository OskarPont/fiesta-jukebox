import { DatabaseSync } from 'node:sqlite';
import { randomBytes, randomUUID, scrypt, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
import path from 'node:path';
import { chmodSync } from 'node:fs';
import nodemailer from 'nodemailer';
import { cookieOpts } from './auth.js';
import { WindowLimiter } from './util.js';
import { reqLang, tr } from './i18n.js';
import { installProviders } from './providers.js';
import { installTv } from './tv.js';

const secret = () => randomBytes(32).toString('base64url');
const hash = (value) => createHash('sha256').update(value).digest('hex');
const cookie = 'fiesta_session';
const minute = 60000;
export const SESSION_DAYS = 30;
export const LINK_MINUTES = 30;
export const ACCOUNT_DAYS = 180;
const ttl = SESSION_DAYS * 86400;
const emailOf = (v) =>
  typeof v === 'string' && v.length <= 254 && /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[^\s@<>(),;:"]+$/.test(v.trim())
    ? v.trim().toLowerCase()
    : '';
const valid = (v) => typeof v === 'string' && v.length >= 10 && v.length <= 512;
async function derive(password, salt = secret()) {
  const key = await promisify(scrypt)(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 48 * 1024 ** 2 });
  return salt + '.' + key.toString('hex');
}

export function accounts(app, cfg, { mail, remove, providers, tenant = () => null, now = Date.now }) {
  const base = cfg.BASE_PATH;
  const root = base + '/api/account';
  app.addHook('onRequest', async (req, reply) => {
    reply.header('Cache-Control', 'no-store');
    reply.header('Referrer-Policy', 'no-referrer');
  });
  const file = path.join(cfg.DATA_DIR, 'accounts.sqlite');
  const db = new DatabaseSync(file);
  chmodSync(file, 0o600);
  db.exec(`
    PRAGMA foreign_keys=ON;
    PRAGMA secure_delete=ON;
    CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, password TEXT, code TEXT UNIQUE);
    CREATE TABLE IF NOT EXISTS invitations(code TEXT PRIMARY KEY, kind TEXT NOT NULL);
    INSERT OR IGNORE INTO invitations SELECT code,'workspace' FROM users WHERE code IS NOT NULL;
    CREATE TABLE IF NOT EXISTS pending_delete(code TEXT PRIMARY KEY);
    CREATE TRIGGER IF NOT EXISTS queue_delete AFTER DELETE ON users WHEN OLD.code IS NOT NULL
      BEGIN INSERT INTO pending_delete VALUES(OLD.code); END;
    CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY, digest TEXT UNIQUE, uid TEXT REFERENCES users ON DELETE CASCADE, expires INTEGER, device TEXT);
    CREATE TABLE IF NOT EXISTS links(digest TEXT PRIMARY KEY, uid TEXT REFERENCES users ON DELETE CASCADE, email TEXT, kind TEXT, expires INTEGER);
    CREATE TABLE IF NOT EXISTS identities(provider TEXT, sub TEXT, uid TEXT REFERENCES users ON DELETE CASCADE, PRIMARY KEY(provider, sub), UNIQUE(uid, provider));
    CREATE TABLE IF NOT EXISTS tvs(id TEXT PRIMARY KEY, digest TEXT UNIQUE, uid TEXT REFERENCES users ON DELETE CASCADE, linked INTEGER, expires INTEGER);
  `);
  // última vez que se entró en la cuenta; a las de antes les empieza a contar ahora
  if (!db.prepare('PRAGMA table_info(users)').all().some((c) => c.name === 'seen')) db.exec('ALTER TABLE users ADD COLUMN seen INTEGER');
  const run = (sql, ...args) => db.prepare(sql).run(...args);
  run('UPDATE users SET seen=? WHERE seen IS NULL', now());
  const get = (sql, ...args) => db.prepare(sql).get(...args);
  const rows = (sql, ...args) => db.prepare(sql).all(...args);
  async function cleanup(code) {
    await remove(code);
    run('DELETE FROM pending_delete WHERE code=?', code);
  }
  const opts = cookieOpts(cfg, { maxAgeS: ttl });
  const session = (req) =>
    get(
      'SELECT u.*, s.id sid FROM sessions s JOIN users u ON s.uid=u.id WHERE digest=? AND expires>?',
      hash(req.cookies[cookie] || ''),
      now(),
    );
  const streams = new Map();
  function track(req, reply, user) {
    if (!user || !/\/api\/(events|admin\/relay)$/.test(req.url.split('?')[0])) return;
    streams.set(reply.raw, user.sid);
    reply.raw.once('close', () => streams.delete(reply.raw));
  }
  function prune() {
    run('DELETE FROM sessions WHERE expires<=?', now());
    run('DELETE FROM links WHERE expires<=?', now());
    for (const [res, sid] of streams) if (!get('SELECT 1 FROM sessions WHERE id=?', sid)) res.end();
    tv.prune();
  }
  /** Cierra las sesiones de la cuenta, menos `keep`, y desvincula sus teles. */
  function signOut(uid, keep = '') {
    run('DELETE FROM sessions WHERE uid=? AND id<>?', uid, keep);
    run('DELETE FROM tvs WHERE uid=?', uid);
  }
  const limits = [40, 10].map((max) => new WindowLimiter({ max, windowMs: 10 * minute, now }));
  const timer = setInterval(() => {
    prune();
    for (const l of limits) l.prune();
  }, minute).unref();
  app.addHook('onClose', async () => {
    clearInterval(timer);
    db.close();
  });
  function sign(req, reply, id) {
    const raw = secret();
    const device =
      (req.headers['user-agent'] || '').match(/Android|iPhone|iPad|Windows|Macintosh|Linux/i)?.[0] || 'Web';
    run('INSERT INTO sessions VALUES(?,?,?,?,?)', randomUUID(), hash(raw), id, now() + ttl * 1000, device);
    run('UPDATE users SET seen=? WHERE id=?', now(), id);
    reply.setCookie(cookie, raw, opts);
  }
  function logout(req, reply) {
    run('DELETE FROM sessions WHERE digest=?', hash(req.cookies[cookie] || ''));
    reply.clearCookie(cookie, { path: opts.path });
    prune();
  }
  function create(email, password = null) {
    const id = randomUUID();
    run('INSERT INTO users(id,email,password,seen) VALUES(?,?,?,?)', id, email, password, now());
    return id;
  }
  const smtp = mail
    ? null
    : nodemailer.createTransport({
        host: cfg.SMTP_HOST,
        port: cfg.SMTP_PORT,
        secure: cfg.SMTP_PORT === 465,
        requireTLS: true,
        connectionTimeout: 10000,
        greetingTimeout: 10000,
        socketTimeout: 15000,
        auth: { user: cfg.SMTP_USER, pass: cfg.SMTP_PASS },
        disableFileAccess: true,
        disableUrlAccess: true,
      });
  async function send(email, kind, uid, es) {
    const token = secret();
    const url = cfg.PUBLIC_URL + '/cuenta/#' + kind + '=' + token;
    run('INSERT INTO links VALUES(?,?,?,?,?)', hash(token), uid, email, kind, now() + LINK_MINUTES * minute);
    const subject =
      kind === 'reset'
        ? es
          ? 'Restablece tu contraseña'
          : 'Reset your password'
        : es
          ? 'Verifica tu correo'
          : 'Verify your email';
    const text =
      subject +
      ' · fiesta.\n\n' +
      url +
      '\n\n' +
      (es
        ? 'Este enlace caduca en 30 minutos. Si no lo pediste, ignóralo.'
        : 'This link expires in 30 minutes. Ignore it if you did not request it.');
    try {
      if (mail) await mail({ email, kind, url });
      else await smtp.sendMail({ from: cfg.SMTP_FROM, to: email, subject, text });
    } catch {
      run('DELETE FROM links WHERE digest=?', hash(token));
      throw new Error('mail unavailable');
    }
  }
  const enabled = installProviders(app, cfg, { providers, session, sign, create, get, run, emailOf });
  const tv = installTv(app, cfg, { session, get, run, secret, hash, tenant, now });
  const methods = (uid) =>
    rows('SELECT provider FROM identities WHERE uid=?', uid).map((x) => x.provider).filter((p) => enabled.includes(p));
  app.get(root, async (req) => {
    const u = session(req);
    return {
      providers: enabled,
      user: u
        ? {
            email: u.email,
            password: !!u.password,
            identities: methods(u.id),
            sessions: rows('SELECT id,device,expires FROM sessions WHERE uid=? ORDER BY expires DESC', u.id).map(
              (s) => ({ ...s, current: s.id === u.sid }),
            ),
            tvs: rows('SELECT id,linked FROM tvs WHERE uid=? ORDER BY linked DESC', u.id),
          }
        : null,
    };
  });
  // Passwords are chosen only after proving control of the mailbox.
  let running = 0, deliveries = 0;
  app.post(root + '/:action', async (req, reply) => {
    const bad = (code = 400) => reply.code(code).send({ error: 'account_' + code, ...(code === 429 && { message: tr(reqLang(req), 'public.limit') }) });
    if (req.headers.origin !== cfg.ORIGIN || req.headers['content-type']?.split(';')[0] !== 'application/json')
      return bad(403);
    const action = req.params.action;
    const { email: input, password, token, id, provider } = req.body || {};
    const email = emailOf(input);
    const u = session(req);
    const limited = ['register', 'login', 'forgot', 'email', 'password', 'finish'].includes(action);
    const hashing = ['login', 'password', 'finish'].includes(action);
    const mailing = ['register', 'email', 'forgot'].includes(action);
    if (limited) {
      const keys = [req.ip, email || u?.id || req.ip];
      if ((hashing && running >= 2) || (mailing && deliveries >= 4) || limits.some((l, i) => !l.allowed(keys[i]))) return bad(429);
      limits.forEach((l, i) => l.hit(keys[i]));
      if (hashing) running++;
      if (mailing) deliveries++;
    }
    try {
      if (['register', 'login', 'forgot', 'email'].includes(action)) {
        if (!email) return bad();
        const existing = get('SELECT * FROM users WHERE email=?', email);
        if (action === 'login') {
          const stored = existing?.password;
          const result = await derive(valid(password) ? password : '', stored?.split('.')[0]);
          if (
            !stored ||
            !valid(password) ||
            !timingSafeEqual(Buffer.from(result), Buffer.from(stored)) ||
            !get('SELECT 1 FROM users WHERE id=? AND email=? AND password=?', existing.id, email, stored)
          )
            return bad(401);
          sign(req, reply, existing.id);
        } else {
          if (action === 'email' && !u) return bad(401);
          const es = reqLang(req) === 'es';
          if (action === 'forgot' && existing) await send(email, 'reset', existing.id, es);
          if (action === 'register' && !existing) await send(email, 'register', null, es);
          if (action === 'email' && !existing) await send(email, 'email', u.id, es);
        }
      } else if (action === 'finish') {
        if (typeof token !== 'string') return bad();
        const read = () => get('SELECT * FROM links WHERE digest=? AND expires>?', hash(token), now());
        const l = read();
        if (!l) return bad();
        if (l.kind === 'email') {
          if (!u || l.uid !== u.id) return bad(401);
          run('UPDATE users SET email=? WHERE id=?', l.email, u.id);
          signOut(u.id, u.sid);
        } else {
          if (!valid(password)) return bad();
          const digest = await derive(password);
          if (!read()) return bad();
          if (l.kind === 'register') {
            if (get('SELECT 1 FROM users WHERE email=?', l.email)) return bad();
            sign(req, reply, create(l.email, digest));
          } else {
            run('UPDATE users SET password=? WHERE id=?', digest, l.uid);
            signOut(l.uid);
            sign(req, reply, l.uid);
          }
        }
        run('DELETE FROM links WHERE email=? OR uid=?', l.email, l.uid);
      } else {
        if (!u) return bad(401);
        if (action === 'password') {
          if (!valid(password)) return bad();
          const digest = await derive(password);
          if (!session(req)) return bad(401);
          run('UPDATE users SET password=? WHERE id=?', digest, u.id);
          run('DELETE FROM links WHERE uid=?', u.id);
          signOut(u.id, u.sid);
        } else if (action === 'revoke') {
          if (typeof id !== 'string') return bad();
          if (id === 'all') signOut(u.id);
          else for (const table of ['sessions', 'tvs']) run(`DELETE FROM ${table} WHERE uid=? AND id=?`, u.id, id);
          if (id === 'all' || id === u.sid) logout(req, reply);
        } else if (action === 'unlink') {
          if (
            typeof provider !== 'string' ||
            (!u.password && !methods(u.id).some((p) => p !== provider))
          )
            return bad();
          run('DELETE FROM identities WHERE uid=? AND provider=?', u.id, provider);
        } else if (action === 'delete') {
          if (email !== u.email) return bad();
          run('DELETE FROM users WHERE id=?', u.id);
          logout(req, reply);
          if (u.code) await cleanup(u.code);
        } else return bad();
      }
      prune();
      return { ok: true };
    } catch {
      return bad(503);
    } finally {
      if (hashing) running--;
      if (mailing) deliveries--;
    }
  });
  async function resumeDeletes() {
    for (const { code } of rows('SELECT code FROM pending_delete')) {
      try { await cleanup(code); }
      catch { app.log.warn('Workspace deletion still pending. Check data directory permissions.'); }
    }
  }
  return {
    session,
    logout,
    track,
    /** Borra, con todo lo suyo, las cuentas en las que nadie entra desde hace ACCOUNT_DAYS. */
    async expire() {
      run('DELETE FROM users WHERE seen<?', now() - ACCOUNT_DAYS * 86400000);
      prune();
      await resumeDeletes();
    },
    pending: (code) => !!get('SELECT 1 FROM pending_delete WHERE code=?', code),
    reserve: (code, kind) => run('INSERT OR IGNORE INTO invitations VALUES(?,?)', code, kind).changes === 1,
    retired: (code) => !!get("SELECT 1 FROM invitations WHERE code=? AND kind='ended'", code),
    retire: (code) => run("UPDATE invitations SET kind='ended' WHERE code=?", code),
    owned: (code) => !!get('SELECT 1 FROM users WHERE code=?', code),
    assign: (id, code) => run('UPDATE users SET code=? WHERE id=? AND code IS NULL', code, id).changes === 1,
  };
}
