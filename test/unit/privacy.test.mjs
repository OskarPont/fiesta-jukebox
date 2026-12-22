import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { config } from '../../src/config.js';
import { createPublicApp } from '../../src/public.js';
import { LINK_MINUTES, SESSION_DAYS } from '../../src/accounts.js';
import { ADMIN_COOKIE, GUEST_TTL_S, makeAdminCookie, verifyAdminCookie } from '../../src/auth.js';
import { PARTIES_MAX } from '../../src/library.js';
import { FLOW_MINUTES } from '../../src/providers.js';
import { Stats } from '../../src/stats.js';
import { FACTS } from '../../web/src/privacy/facts.ts';

const origin = 'https://example.org';
const KEY = 'server-key-for-tests-123';
const HOST = 'zoraida@example.org', PARTY = 'Verbena Inconfundible', GUEST = 'Hermenegilda', IP = '198.51.100.77';

async function setup(t, extra = {}) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'privacy-'));
  const pages = path.join(dir, 'pages'), data = path.join(dir, 'data');
  for (const page of ['assets', 'estadisticas', 'privacidad']) await fs.mkdir(path.join(pages, page), { recursive: true });
  for (const page of ['estadisticas', 'privacidad']) await fs.writeFile(path.join(pages, page, 'index.html'), '<!doctype html>' + page);
  const box = [];
  const cfg = { ...config, ACCOUNTS: true, MOCK: true, SECURE: true, BASE_PATH: '/f', PUBLIC_URL: origin + '/f', ORIGIN: origin,
    DATA_DIR: data, PUBLIC_DIR: pages, COOKIE_SECRET: 'test-cookie-secret', ADMIN_KEY: KEY, ...extra };
  let service;
  const start = async (change = {}) => { await service?.close(); service = await createPublicApp({ ...cfg, ...change }, { mail: (m) => box.push(m) }); };
  await start();
  t.after(async () => { await service.close(); await fs.rm(dir, { recursive: true, force: true }); });
  const call = (url, payload, cookie = '', headers = {}) => service.app.inject({ method: payload ? 'POST' : 'GET', url: '/f/' + url, payload,
    headers: { cookie, origin, ...headers }, remoteAddress: IP });
  const ok = async (...args) => { const r = await call(...args); assert.equal(r.statusCode, 200, args[0] + ' ' + r.body); return r; };
  const cookieOf = (r) => r.headers['set-cookie'].split(';')[0];
  /** Un anfitrión con su espacio y un Spotify simulado conectado. */
  async function host() {
    await ok('api/account/register', { email: HOST });
    const cookie = cookieOf(await ok('api/account/finish', { password: 'distinct-test-password', token: box.at(-1).url.split('=').at(-1) }));
    const { code } = (await ok('api/parties', {}, cookie)).json();
    attach(code);
    return { cookie, code, admin: (route, body) => ok(`w/${code}/api/admin/${route}`, body, cookie) };
  }
  function attach(code) {
    const { spotify, mock } = service.tenants.get(code);
    spotify.relay.attach(async (rpc) => {
      const res = await mock.http(rpc.url, { method: rpc.method, headers: { authorization: 'Bearer mock-access-0' }, body: rpc.body });
      spotify.relay.answer(rpc.id, { status: res.status, body: await res.text() });
    });
  }
  return { call, ok, cookieOf, host, attach, restart: start, stop: () => service.close(), data: path.join(data, 'accounts-v1') };
}
async function join(s, invite, name = GUEST) {
  const cookie = s.cookieOf(await s.ok(`p/${invite}/api/join`, { name }));
  return { cookie, api: (route, body) => s.call(`p/${invite}/api/${route}`, body, cookie) };
}
async function filesIn(dir) {
  const entries = await fs.readdir(dir, { recursive: true, withFileTypes: true });
  return Promise.all(entries.filter((e) => e.isFile()).map(async (e) => ({ name: e.name, text: await fs.readFile(path.join(e.parentPath, e.name), 'latin1') })));
}

test('el contador solo guarda fechas y tres números', async (t) => {
  const s = await setup(t);
  const { code, admin } = await s.host();
  const { party } = (await admin('party/start', { name: PARTY })).json();
  const guest = await join(s, party.code);
  const [song] = (await guest.api('search?q=fuego')).json().results;
  assert.equal((await guest.api('queue', { uri: song.uri })).statusCode, 200);
  // lo que no añade nada no suma: volver a entrar, pedir una repetida o entrar con un código falso
  assert.equal((await guest.api('join', { name: GUEST })).statusCode, 200);
  assert.notEqual((await guest.api('queue', { uri: song.uri })).statusCode, 200);
  assert.notEqual((await s.call('p/zzzzzz/api/join', { name: GUEST })).statusCode, 200);

  const today = new Date().toLocaleDateString('sv-SE');
  const saved = async () => fs.readFile(path.join(s.data, 'stats.json'), 'utf8');
  await s.restart();
  assert.deepEqual(JSON.parse(await saved()), { days: { [today]: { parties: 1, guests: 1, songs: 1 } } });
  // tras reiniciar sigue sumando, y otra persona cuenta aparte
  await join(s, party.code, 'Otra persona');
  await s.restart();
  const text = await saved();
  assert.match(text, /^\{"days":\{"\d{4}-\d{2}-\d{2}":\{"parties":1,"guests":2,"songs":1\}\}\}$/);
  for (const secret of [HOST, PARTY, GUEST, IP, code, party.code, party.id, song.name, song.trackId]) assert.ok(!text.includes(secret), secret);
});

test('un contador dañado o sin permisos no rompe nada', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'stats-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  await fs.writeFile(path.join(dir, 'stats.json'), JSON.stringify({ days: { '2026-12-01': { parties: 2, guests: 'x', songs: -1, name: 'Ana' }, otra: { parties: 9 } } }));
  assert.deepEqual(new Stats(dir).days, { '2026-12-01': { parties: 2, guests: 0, songs: 0 } });
  const errors = [];
  const broken = new Stats(path.join(dir, 'no-existe'), { onError: (e) => errors.push(e) });
  broken.add('songs');
  broken.flush();
  assert.equal(errors.length, 1);
  assert.equal(broken.days[broken.today()].songs, 1);
});

test('las estadísticas responden 401 sin la clave del servidor', async (t) => {
  const s = await setup(t);
  const { cookie: hostCookie, code } = await s.host();
  const both = async (cookie, status) => {
    for (const url of ['estadisticas/', 'api/stats']) {
      const r = await s.call(url, undefined, cookie);
      assert.equal(r.statusCode, status, url);
      assert.equal(r.headers['cache-control'], 'no-store', url);
      if (status === 401) assert.ok(!r.body.includes('days'), url);
    }
  };
  await both('', 401);
  await both(hostCookie, 401);                                             // un anfitrión no es quien lleva el servidor
  await both('fiesta_stats=' + makeAdminCookie('test-cookie-secret'), 401); // firmada con otro secreto
  for (const key of ['', 'server-key-for-tests-124', null, { a: 1 }]) assert.equal((await s.call('api/stats', { key })).statusCode, 401);
  assert.equal((await s.call('api/stats', { key: KEY }, '', { origin: 'https://evil.example' })).statusCode, 403);

  const r = await s.ok('api/stats', { key: KEY });
  assert.match(r.headers['set-cookie'], /^fiesta_stats=.*HttpOnly; Secure; SameSite=Lax/);
  assert.deepEqual(Object.keys(r.json()), ['today', 'days']);
  const cookie = s.cookieOf(r);
  await both(cookie, 200);
  assert.equal((await s.call('api/stats', { key: KEY })).statusCode, 429);  // seis intentos en un minuto
  // esa cookie no abre ningún panel, y deja de valer al cambiar la clave
  assert.equal(verifyAdminCookie('test-cookie-secret', cookie.split('=')[1]), false);
  assert.equal((await s.call(`w/${code}/api/admin/status`, undefined, ADMIN_COOKIE + '=' + cookie.split('=')[1])).statusCode, 401);
  await s.restart({ ADMIN_KEY: 'another-server-key-123' });
  await both(cookie, 401);
  await s.restart({ ADMIN_KEY: '' });
  assert.equal((await s.call('api/stats', { key: '' })).statusCode, 401);
});

test('la página de privacidad enseña los datos de esta instalación', async (t) => {
  const s = await setup(t);
  assert.equal((await s.ok('privacidad/')).body, '<!doctype html>privacidad');
  assert.equal((await s.call('privacidad')).headers.location, '/f/privacidad/');
  assert.deepEqual((await s.ok('api/privacy')).json(), { accounts: true, contact: null, retentionDays: null });
  await s.restart({ PRIVACY_CONTACT: 'hola@example.org', PRIVACY_RETENTION_DAYS: 90 });
  assert.deepEqual((await s.ok('api/privacy')).json(), { accounts: true, contact: 'hola@example.org', retentionDays: 90 });
});

test('los plazos de la página de privacidad son los del servidor', () => {
  assert.deepEqual({ parties: PARTIES_MAX, sessionDays: SESSION_DAYS, guestHours: GUEST_TTL_S / 3600, linkMinutes: LINK_MINUTES, flowMinutes: FLOW_MINUTES },
    { parties: FACTS.parties, sessionDays: FACTS.sessionDays, guestHours: FACTS.guestHours, linkMinutes: FACTS.linkMinutes, flowMinutes: FACTS.flowMinutes });
});

// Si esta prueba falla porque se guarda algo nuevo, cuéntalo también en la página de privacidad (privacy.* en i18n-dict.ts).
test('no se guarda nada que la página de privacidad no cuente', async (t) => {
  const s = await setup(t);
  const { cookie, code, admin } = await s.host();
  const { party } = (await admin('party/start', { name: PARTY })).json();
  const guest = await join(s, party.code);
  const [song] = (await guest.api('search?q=fuego')).json().results;
  assert.equal((await guest.api('queue', { uri: song.uri })).statusCode, 200);
  await s.restart();
  const json = async (name) => JSON.parse(await fs.readFile(path.join(s.data, 'parties', code, name), 'utf8'));
  const known = (value, fields, what) => assert.deepEqual(Object.keys(value).filter((k) => !fields.includes(k)), [], what);

  const state = await json('state.json');
  known(state, ['settings', 'presets', 'clientId', 'party', 'guests', 'queue', 'nowPlaying', 'history', 'fed', 'pausedByUs', 'chosenDeviceId',
    'lastGlobalControlAt', 'player', 'flags', 'showSummary'], 'state.json');
  known(Object.values(state.guests)[0], ['id', 'name', 'joinedAt', 'lastSeen', 'banned', 'partyId', 'lastAddAt', 'lastControlAt', 'added'], 'invitado');
  assert.deepEqual(state.queue[0].addedBy, { id: Object.values(state.guests)[0].id, name: GUEST });

  // al terminar se va la lista de invitados y se queda el nombre junto a lo que pidió
  s.attach(code);
  await admin('party/stop', {});
  await s.restart();
  assert.deepEqual((await json('state.json')).guests, {});
  known((await json('library.json')).parties[0], ['id', 'name', 'startedAt', 'endedAt', 'joined', 'history'], 'fiesta archivada');

  const db = new DatabaseSync(path.join(s.data, 'accounts.sqlite'));
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((x) => x.name);
  const columns = Object.fromEntries(tables.map((name) => [name, db.prepare(`PRAGMA table_info(${name})`).all().map((c) => c.name).join()]));
  db.close();
  assert.deepEqual(columns, { users: 'id,email,password,code', invitations: 'code,kind', pending_delete: 'code', sessions: 'id,digest,uid,expires,device',
    links: 'digest,uid,email,kind,expires', identities: 'provider,sub,uid' });

  // las cookies que pone el servidor están en la página (fiesta_oauth es de la instalación personal y fiesta_stats, de quien lleva el servidor)
  const page = await fs.readFile(new URL('../../web/src/privacy/main.tsx', import.meta.url), 'utf8');
  const src = new URL('../../src/', import.meta.url);
  const names = new Set();
  for (const file of await fs.readdir(src)) for (const [, name] of (await fs.readFile(new URL(file, src), 'utf8')).matchAll(/'(fiesta_[a-z_]+)'/g)) names.add(name);
  for (const name of names) if (!['fiesta_oauth', 'fiesta_stats'].includes(name)) assert.ok(page.includes(name), name);

  // borrar la cuenta borra todo salvo los códigos usados; la IP no se ha escrito nunca
  for (const { name, text } of await filesIn(s.data)) assert.ok(!text.includes(IP), name);
  assert.ok((await filesIn(s.data)).some(({ text }) => text.includes(HOST)));
  await s.ok('api/account/delete', { email: HOST }, cookie);
  await s.stop();
  const left = await filesIn(s.data);
  for (const { name, text } of left) for (const secret of [HOST, PARTY, GUEST, song.trackId]) assert.ok(!text.includes(secret), name + ': ' + secret);
  assert.deepEqual(left.map((f) => f.name).sort(), ['accounts.sqlite', 'stats.json']);
});
