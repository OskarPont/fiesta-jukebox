import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { generateKeyPairSync, sign, createHash } from 'node:crypto';
import * as oidc from 'openid-client';
import { config } from '../../src/config.js';
import { createPublicApp } from '../../src/public.js';

const email = 'guest@example.org',
  password = 'distinct-test-password-111';
const origin = 'https://example.org';
const cookieOf = (r) => r.headers['set-cookie'].split(';')[0];
async function setup(t, providers, deliver) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'accounts-'));
  const box = [];
  const logs = [];
  let clock = Date.now();
  const cfg = {
    ...config,
    ACCOUNTS: true,
    DATA_DIR: dir,
    MOCK: true,
    SECURE: true,
    BASE_PATH: '/f',
    PUBLIC_URL: origin + '/f',
    ORIGIN: origin,
    COOKIE_SECRET: 'test-cookie-secret',
  };
  const start = () =>
    createPublicApp(cfg, {
      logger: true,
      logStream: { write: (line) => logs.push(line) },
      mail: deliver || ((m) => box.push(m)),
      providers,
      now: () => clock,
    });
  let s = await start();
  t.after(async () => {
    await s.close();
    await fs.rm(dir, { recursive: true, force: true });
  });
  const call = (route, payload, cookie = '', from = origin) =>
    s.app.inject({ url: '/f/' + route, method: payload ? 'POST' : 'GET', headers: { cookie, origin: from }, payload });
  const api = (a, b, c, o) => call('api/account' + (a ? '/' + a : ''), b, c, o);
  const token = () => box.at(-1).url.split('=').at(-1);
  async function register(address = email) {
    assert.equal((await api('register', { email: address })).statusCode, 200);
    const r = await api('finish', { password, token: token() });
    assert.equal(r.statusCode, 200, r.body);
    assert.match(r.headers['set-cookie'], /HttpOnly; Secure; SameSite=Lax/);
    return cookieOf(r);
  }
  return {
    api,
    call,
    register,
    token,
    logs,
    dir,
    advance: () => (clock += 1800001),
    restart: async () => {
      await s.close();
      s = await start();
    },
  };
}
test('verified password registration, recovery, single-use links and revocation', async (t) => {
  const { api, register, token, dir, logs, advance } = await setup(t);
  const a = await register();
  assert.equal((await api('finish', { token: token(), password })).statusCode, 400);
  const b = cookieOf(await api('login', { email, password }));
  assert.equal((await api('', null, a)).json().user.sessions.length, 2);
  assert.equal((await api('password', { password }, a, 'https://other.example')).statusCode, 403);
  const updated = password + '2';
  assert.equal((await api('password', { password: updated }, a)).statusCode, 200);
  assert.equal((await api('revoke', { id: 'all' }, b)).statusCode, 401);
  assert.equal((await api('login', { email, password })).statusCode, 401);
  await api('forgot', { email });
  advance();
  assert.equal((await api('finish', { token: token(), password })).statusCode, 400);
  await api('forgot', { email });
  const reset = await api('finish', { token: token(), password });
  assert.equal(reset.statusCode, 200);
  assert.equal((await api('revoke', { id: 'all' }, a)).statusCode, 401);
  const bytes = await fs.readFile(path.join(dir, 'accounts-v1/accounts.sqlite'));
  for (const value of [password, token(), cookieOf(reset).split('=')[1]]) {
    assert.equal(bytes.includes(value), false);
    assert.ok(!logs.join('').includes(value));
  }
});
test('private workspace survives restart, rejects other hosts and goes away with account', async (t) => {
  const { api, call, register, dir, restart } = await setup(t);
  const a = await register(),
    b = await register('two@example.org');
  const r = await call('api/parties', {}, a);
  const { code, hostKey } = r.json();
  assert.ok(code);
  assert.equal(hostKey, undefined);
  assert.equal((await call('w/' + code + '/api/admin/client-id', { clientId: 'mock' }, a)).statusCode, 200);
  await restart();
  const status = 'w/' + code + '/api/admin/status';
  assert.equal((await call(status, null, a)).json().spotify.clientId, 'mock');
  assert.equal((await call(status, null, b)).statusCode, 401);
  assert.equal((await call('w/' + code + '/api/admin/login', { key: 'test' }, a)).statusCode, 403);
  assert.equal((await call('api/parties', {}, a)).json().code, code);
  const folder = path.join(dir, 'accounts-v1/parties', code);
  await fs.writeFile(path.join(folder, 'library.json'), '{}');
  assert.equal((await api('delete', { email }, a)).statusCode, 200);
  await assert.rejects(fs.access(folder), { code: 'ENOENT' });
  assert.equal((await call(status, null, a)).statusCode, 404);
  assert.equal((await api('', null, b)).json().user.email, 'two@example.org');
});
test('Google code flow validates PKCE, state and nonce with fake OpenID provider', async (t) => {
  const issuer = 'https://issuer.example';
  const client = new oidc.Configuration(
    {
      issuer,
      authorization_endpoint: issuer + '/authorize',
      token_endpoint: issuer + '/token',
      jwks_uri: issuer + '/keys',
    },
    'test-id',
    'test-secret',
  );
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const { call, api, register } = await setup(t, { google: client });
  await register();
  const start = await call('cuenta/google');
  const q = new URL(start.headers.location).searchParams;
  const encode = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
  client[oidc.customFetch] = async (url, options) => {
    if (String(url).endsWith('/keys')) return Response.json({ keys: [publicKey.export({ format: 'jwk' })] });
    const v = new URLSearchParams(options.body).get('code_verifier');
    assert.equal(createHash('sha256').update(v).digest('base64url'), q.get('code_challenge'));
    const iat = Math.floor(Date.now() / 1000);
    const payload =
      encode({ alg: 'RS256' }) +
      '.' +
      encode({
        iss: issuer,
        aud: 'test-id',
        sub: 'google-user',
        nonce: q.get('nonce'),
        iat,
        exp: iat + 300,
        email,
        email_verified: true,
      });
    const id_token = payload + '.' + sign('sha256', Buffer.from(payload), privateKey).toString('base64url');
    return Response.json({ id_token, access_token: 'fake', token_type: 'Bearer' });
  };
  const path = 'cuenta/google/callback?code=fake&state=' + q.get('state');
  const result = await call(path, null, cookieOf(start));
  assert.equal(result.headers.location, '/f/cuenta/');
  const session = result.cookies.find((x) => x.name === 'fiesta_session');
  assert.deepEqual((await api('', null, 'fiesta_session=' + session.value)).json().user.identities, ['google']);
  assert.match((await call(path, null, cookieOf(start))).headers.location, /error/);
});

test('email verification, login ambiguity, individual revocation and legacy isolation', async (t) => {
  const { api, call, register, dir, restart, token } = await setup(t);
  const old = path.join(dir, 'parties', 'abcdef');
  await fs.mkdir(old, { recursive: true });
  await fs.writeFile(path.join(old, 'tenant.json'), '{}');
  await restart();
  assert.equal((await call('api/parties/abcdef')).statusCode, 404);
  assert.equal(await fs.readFile(path.join(old, 'tenant.json'), 'utf8'), '{}');
  const a = await register();
  assert.deepEqual((await api('', null, a)).json().providers, []);
  const wrong = await api('login', { email, password: 'wrong value' });
  const unknown = await api('login', { email: 'unknown@example.org', password });
  assert.equal(wrong.statusCode, 401);
  assert.equal(wrong.body, unknown.body);
  const b = cookieOf(await api('login', { email, password }));
  const other = (await api('', null, a)).json().user.sessions.find((s) => !s.current);
  await api('revoke', { id: other.id }, a);
  assert.equal((await api('password', { password }, b)).statusCode, 401);
  const next = 'new@example.org';
  await api('email', { email: next }, a);
  assert.equal((await api('', null, a)).json().user.email, email);
  assert.equal((await api('finish', { token: token() }, b)).statusCode, 401);
  assert.equal((await api('finish', { token: token() }, a)).statusCode, 200);
  assert.equal((await api('', null, a)).json().user.email, next);
});

test('failed workspace removal is retried after restart', async (t) => {
  const { api, call, register, dir, restart } = await setup(t);
  const a = await register();
  const { code } = (await call('api/parties', {}, a)).json();
  const folder = path.join(dir, 'accounts-v1/parties', code);
  const rm = t.mock.method(fs, 'rm', async () => { throw new Error('disk busy'); }, { times: 2 });
  assert.equal((await api('delete', { email }, a)).statusCode, 503);
  await restart();
  assert.equal((await call('api/parties/' + code)).statusCode, 404);
  rm.mock.restore();
  await fs.access(folder);
  assert.equal((await api('', null, a)).json().user, null);
  await restart();
  await assert.rejects(fs.access(folder), { code: 'ENOENT' });
});

test('disabled providers do not count as a remaining login method', async (t) => {
  const { DatabaseSync } = await import('node:sqlite');
  const providers = { google: {}, apple: {} };
  const { api, register, dir, restart } = await setup(t, providers);
  const a = await register();
  const db = new DatabaseSync(path.join(dir, 'accounts-v1/accounts.sqlite'));
  db.exec(`UPDATE users SET password=NULL;
    INSERT INTO identities SELECT 'google','one',id FROM users;
    INSERT INTO identities SELECT 'apple','two',id FROM users;`);
  db.close();
  delete providers.apple;
  await restart();
  assert.deepEqual((await api('', null, a)).json().user.identities, ['google']);
  assert.equal((await api('unlink', { provider: 'google' }, a)).statusCode, 400);
});

test('bounded deliveries do not prevent login', async (t) => {
  const slow = Promise.withResolvers();
  const waiting = Promise.withResolvers();
  let n = 0;
  const { api } = await setup(t, {}, () => {
    if (++n === 4) waiting.resolve();
    if (n <= 4) return slow.promise;
  });
  const pending = ['one', 'two', 'three', 'four'].map((name) => api('register', { email: name + '@example.org' }));
  await waiting.promise;
  try {
    const excess = await api('register', { email: 'five@example.org' });
    assert.equal(excess.statusCode, 429);
    assert.equal((await api('login', { email, password })).statusCode, 401);
  } finally {
    slow.resolve();
    await Promise.all(pending);
  }
  assert.equal((await api('register', { email: 'five@example.org' })).statusCode, 200);
});

test('invitations expire independently of host, history and browser sessions', async (t) => {
  const { default: QRCode } = await import('qrcode');
  const { call, register, restart } = await setup(t);
  const a = await register(), b = await register('second@example.org');
  const workspace = (await call('api/parties', {}, a)).json();
  const other = (await call('api/parties', {}, b)).json();
  assert.equal(workspace.url, origin + '/f/panel/');
  assert.equal((await call('panel/')).headers.location, '/f/cuenta/');
  const admin = 'w/' + workspace.code + '/api/admin/';
  const secondAdmin = 'w/' + other.code + '/api/admin/';
  const start = async (name) => (await call(admin + 'party/start', { name }, a)).json().party;
  const first = await start('First');
  assert.match(first.code, /^[a-z2-9]{6}$/);
  const old = 'p/' + first.code + '/';
  const qr = (await call(admin + 'qr.svg', null, a)).body;
  assert.equal(qr, await QRCode.toString(origin + '/f/' + old,
    { type: 'svg', margin: 1, errorCorrectionLevel: 'M' }));
  const guest = cookieOf(await call(old + 'api/join', { name: 'Guest' }));
  assert.equal((await call(old + 'api/admin/status', null, a)).statusCode, 401);
  assert.equal((await call(admin + 'party/stop', {}, b)).statusCode, 401);
  assert.equal((await call('api/parties/' + workspace.code)).statusCode, 404);
  assert.equal(first.pin, undefined);
  assert.equal((await call(old + 'api/party')).json().needsPin, false);
  assert.equal((await call(admin + 'party/code', {}, b)).statusCode, 401);
  const rotated = (await call(admin + 'party/code', {}, a)).json().code;
  assert.notEqual(rotated, first.code);
  assert.equal((await call(old + 'api/join', { name: 'Late' })).statusCode, 410);
  assert.equal((await call('api/parties/' + first.code)).statusCode, 410);
  assert.equal((await call('p/' + rotated + '/api/join', { name: 'New guest' })).statusCode, 200);
  assert.equal((await call(admin + 'qr.svg', null, a)).body, await QRCode.toString(origin + '/f/p/' + rotated + '/',
    { type: 'svg', margin: 1, errorCorrectionLevel: 'M' }));
  await restart();
  assert.equal((await call(old + 'api/me', null, guest)).statusCode, 200);
  assert.equal((await call(admin + 'party/stop', {}, a)).statusCode, 200);
  assert.equal((await call(old)).statusCode, 410);
  assert.match((await call(old + '?lang=es')).body, /Esta fiesta ha terminado/);
  for (let i = 0; i < 25; i++) {
    assert.equal((await call(old + 'api/party')).statusCode, 410);
  }
  const next = await start('Second');
  assert.equal((await call('api/parties/' + next.code)).statusCode, 200);
  assert.notEqual(next.code, first.code);
  await restart();
  assert.equal((await call(admin + 'history/' + first.id, null, a)).statusCode, 200);
  assert.equal((await call(admin + 'history/' + first.id, null, b)).statusCode, 401);
  assert.equal((await call(secondAdmin + 'history/' + first.id, null, b)).statusCode, 404);
  assert.equal((await call('api/parties/' + first.code)).statusCode, 410);
  assert.equal((await call(old + 'api/join', { name: 'Old' }, guest)).statusCode, 410);
  assert.equal((await call('api/parties/' + next.code)).statusCode, 200);
  assert.equal((await call('p/' + next.code + '/api/me', null, guest)).statusCode, 401);
  assert.equal((await call('p/' + next.code + '/api/join', { name: 'New' })).statusCode, 200);
  assert.notEqual((await call(admin + 'qr.svg', null, a)).body, qr);
});

test('failed event writes preserve access and retry uncommitted history at restart', async (t) => {
  const { default: sync } = await import('node:fs');
  const { call, register, restart, dir } = await setup(t);
  const a = await register();
  const { code } = (await call('api/parties', {}, a)).json();
  const admin = 'w/' + code + '/api/admin/';
  const folder = path.join(dir, 'accounts-v1/parties', code);
  const rename = sync.renameSync;
  let blocked = 'state.json';
  t.mock.method(sync, 'renameSync', (src, dest) => {
    if (dest === path.join(folder, blocked)) throw new Error('test disk full');
    return rename(src, dest);
  });
  assert.equal((await call(admin + 'party/start', {}, a)).statusCode, 500);
  assert.equal((await call(admin + 'status', null, a)).json().party, null);
  blocked = '';
  const { party } = (await call(admin + 'party/start', {}, a)).json();
  const invite = 'p/' + party.code + '/api/';
  const guest = cookieOf(await call(invite + 'join', { name: 'Sam' }));
  blocked = 'state.json';
  assert.equal((await call(admin + 'party/code', {}, a)).statusCode, 500);
  assert.equal((await call(invite + 'me', null, guest)).statusCode, 200);
  blocked = '';
  await restart();
  assert.equal((await call(invite + 'me', null, guest)).statusCode, 200);
  blocked = 'library.json';
  assert.equal((await call(admin + 'party/stop', {}, a)).statusCode, 500);
  assert.equal((await call(invite + 'me', null, guest)).statusCode, 410);
  const state = async () => JSON.parse(await fs.readFile(path.join(folder, 'state.json'), 'utf8'));
  assert.ok(!(await state()).party.archived);
  await restart();
  assert.ok(!(await state()).party.archived);
  blocked = '';
  await restart();
  assert.ok((await state()).party.archived);
  const history = JSON.parse(await fs.readFile(path.join(folder, 'library.json'), 'utf8'));
  assert.deepEqual(history.parties.map((p) => p.id), [party.id]);
});
