import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { ACCOUNT_DAYS } from '../../src/accounts.js';
import { NAMES_DAYS } from '../../src/library.js';
import { QUEUE_MAX } from '../../src/party.js';
import { GUEST, HOST, IP, PARTY, filesIn, join, setup } from './public-setup.mjs';

/** Una fiesta en marcha con un invitado que ha pedido una canción. */
async function party(s, h) {
  const { party } = (await h.admin('party/start', { name: PARTY })).json();
  const guest = await join(s, party.code);
  const [song] = (await guest.api('search?q=fuego')).json().results;
  assert.equal((await guest.api('queue', { uri: song.uri })).statusCode, 200);
  return { ...party, guest, song };
}
const saved = async (s, code, name) => JSON.parse(await fs.readFile(path.join(s.data, 'parties', code, name), 'utf8'));

test('una fiesta sin actividad se cierra a las 12 horas y pasa al historial', async (t) => {
  const s = await setup(t);
  const h = await s.host();
  const p = await party(s, h);
  const { party: live, store } = s.tenant(h.code);
  const active = async () => (await s.call(`p/${p.code}/api/party`)).statusCode === 200;

  await s.later(11.9);
  assert.ok(await active());
  // cuentan un invitado, el anfitrión y una canción pedida que suena
  assert.equal((await p.guest.api('join', { name: GUEST })).statusCode, 200);
  await s.later(11.9);
  await h.admin('party/rename', { name: PARTY });
  await s.later(11.9);
  assert.ok(await active());
  const song = (addedBy) => ({ trackId: 'x', name: 'x', artists: [], isPlaying: true, at: live.now(), durationMs: 200000, progressMs: 0, playLikes: [], fromQueue: addedBy && { addedBy } });
  store.state.nowPlaying = song({ id: 'g', name: GUEST });
  await s.later(11.9);
  assert.ok(await active());

  // no cuentan mirar el panel, las respuestas del navegador del anfitrión ni su propia música
  assert.equal((await p.guest.api('join', { name: GUEST })).statusCode, 200);
  store.state.nowPlaying = song(null);
  const lastSign = live.now();
  await s.later(3);
  await s.ok(`w/${h.code}/api/admin/status`, undefined, h.cookie);
  await s.call(`w/${h.code}/api/admin/relay/nada`, { status: 200, body: '' }, h.cookie);
  store.state.nowPlaying = song(null);
  assert.equal(live.lastActivity(), lastSign);
  assert.ok(await active());
  await s.later(9);
  assert.equal((await s.call(`p/${p.code}/api/party`)).statusCode, 410);

  const state = await saved(s, h.code, 'state.json');
  assert.equal(state.party.active, false);
  assert.deepEqual([state.guests, state.queue], [{}, []]);
  const [archived] = (await saved(s, h.code, 'library.json')).parties;
  assert.equal(archived.name, PARTY);
  assert.equal(archived.joined, 1);
  assert.equal(archived.endedAt, lastSign);           // acabó cuando se fue la gente, no 12 horas después
  assert.equal((await h.admin('party/start', { name: 'Otra' })).statusCode, 200);
});

test('una fiesta que caducó con el servidor apagado se cierra al arrancar', async (t) => {
  const s = await setup(t);
  const h = await s.host();
  const p = await party(s, h);
  await s.stop();
  const file = path.join(s.data, 'parties', h.code, 'state.json');
  const state = JSON.parse(await fs.readFile(file, 'utf8'));
  for (const k of ['startedAt', 'lastGuestAt', 'lastHostAt']) if (state.party[k]) state.party[k] -= 13 * 3600000;
  await fs.writeFile(file, JSON.stringify(state));
  await s.restart();
  assert.equal((await s.call(`p/${p.code}/api/party`)).statusCode, 410);
});

test('a los 90 días se olvidan los invitados y quedan los números', async (t) => {
  const s = await setup(t);
  const h = await s.host();
  const p = await party(s, h);
  const { store } = s.tenant(h.code);
  const [{ addedBy }] = store.state.queue;
  const entry = { trackId: p.song.trackId, uri: p.song.uri, name: p.song.name, artists: p.song.artists, image: null, playedAt: Date.now(), playLikes: 2, queueLikes: 1, partyId: p.id };
  store.state.history.push({ ...entry, addedBy }, { ...entry, trackId: 'otra', addedBy: null, filler: 'host', playLikes: 0, queueLikes: 0 });
  store.state.nowPlaying = { ...entry, isPlaying: false, at: Date.now(), fromQueue: { addedBy } };
  await h.admin('party/stop', {});
  const past = async () => (await s.ok(`w/${h.code}/api/admin/history/${p.id}`, undefined, h.cookie)).json();
  const before = await past();
  assert.equal(before.summary.bestDj.name, GUEST);

  const files = async () => (await filesIn(path.join(s.data, 'parties', h.code))).map((f) => f.text).join();
  await s.later(NAMES_DAYS * 24 - 1);
  await s.stop();
  assert.ok((await files()).includes(GUEST));
  await s.restart();
  await s.later(2);
  await s.stop();
  for (const secret of [GUEST, addedBy.id, p.guest.cookie.split('=')[1]]) assert.ok(!(await files()).includes(secret), secret);

  await s.restart();
  await h.login();
  const after = await past();
  const numbers = ({ summary: { songs, requested, likes, joined } }) => ({ songs, requested, likes, joined });
  assert.deepEqual(numbers(after), numbers(before));
  assert.deepEqual(numbers(after), { songs: 2, requested: 1, likes: 3, joined: 1 });
  assert.equal(after.summary.bestDj, null);
  assert.equal(after.summary.forgotten, true);
  assert.deepEqual(after.history.map((x) => [x.name, x.addedBy, x.filler]).sort(), before.history.map((x) => [x.name, null, x.filler]).sort());
  assert.equal((await h.admin('party/start', { name: 'Otra' })).statusCode, 200);
});

test('una cuenta sin usar se borra a los 180 días con todo lo suyo, y las usadas no', async (t) => {
  const s = await setup(t);
  const old = await s.host();
  const p = await party(s, old);
  const other = await s.host('otra@example.org');
  await s.later((ACCOUNT_DAYS - 1) * 24);
  // las sesiones caducadas ya no están en la base de datos
  const query = (sql) => { const db = new DatabaseSync(path.join(s.data, 'accounts.sqlite')); try { return db.prepare(sql).all().map((x) => Object.values(x)[0]); } finally { db.close(); } };
  assert.deepEqual(query('SELECT id FROM sessions'), []);
  assert.deepEqual(query('SELECT email FROM users ORDER BY email'), ['otra@example.org', HOST].sort());
  await s.ok('api/account/login', { email: 'otra@example.org', password: 'distinct-test-password' });
  await s.later(25);
  assert.deepEqual(query('SELECT email FROM users'), ['otra@example.org']);
  assert.equal(s.tenant(old.code), undefined);
  assert.ok(s.tenant(other.code));
  await s.stop();
  for (const { name, text } of await filesIn(s.data)) for (const secret of [HOST, PARTY, GUEST, p.song.trackId]) assert.ok(!text.includes(secret), name + ': ' + secret);
});

test('a las cuentas de antes les empieza a contar el plazo al actualizar', async (t) => {
  const s = await setup(t);
  await s.host();
  await s.stop();
  const db = new DatabaseSync(path.join(s.data, 'accounts.sqlite'));
  db.exec('ALTER TABLE users DROP COLUMN seen');
  db.close();
  await s.restart();
  await s.later(24 * (ACCOUNT_DAYS - 1));
  await s.ok('api/account/login', { email: HOST, password: 'distinct-test-password' });
});

test('los límites responden 429 en el idioma del visitante', async (t) => {
  const s = await setup(t, { MAX_PARTIES: 1, MAX_HOSTS: 2 });
  const says = async (call, es, en) => {
    for (const [lang, text] of [['es', es], ['en', en]]) {
      const r = await call({ 'accept-language': lang });
      assert.equal(r.statusCode, 429, r.body);
      assert.match(r.json().message, text);
    }
  };
  const a = await s.host(), b = await s.host('b@example.org');
  const start = (h, headers) => s.call(`w/${h.code}/api/admin/party/start`, { name: PARTY }, h.cookie, headers);
  const p = await party(s, a);

  // fiestas a la vez: la segunda espera a que acabe la primera
  await says((l) => start(b, l), /demasiadas fiestas en marcha/, /Too many parties/);
  await a.admin('party/stop', {});
  assert.equal((await start(b)).statusCode, 200);
  // espacios de anfitrión: quien ya tiene el suyo sigue entrando
  const c = await s.host('c@example.org');
  assert.equal(c.denied.json().error, 'full');
  await says((l) => s.call('api/parties', {}, c.cookie, l), /no caben más anfitriones/, /no room for new hosts/);
  assert.equal((await s.call('api/parties', {}, a.cookie)).json().code, a.code);

  // cola llena
  const { store } = s.tenant(b.code);
  const guest = await join(s, store.state.party.code);
  const [song] = (await guest.api('search?q=fuego')).json().results;
  store.state.queue = Array.from({ length: QUEUE_MAX }, (_, i) => ({ qid: 'q' + i, trackId: 't' + i, addedBy: { id: 'x', name: 'x' }, votes: [], addedAt: i }));
  await says((l) => s.call(`p/${store.state.party.code}/api/queue`, { uri: song.uri }, guest.cookie, l), /cola está llena: 200/, /queue is full: 200/);
  store.state.queue.pop();
  assert.equal((await guest.api('queue', { uri: song.uri })).statusCode, 200);

  // códigos nuevos: diez en diez minutos por anfitrión (uno ya gastado al empezar)
  for (let i = 0; i < 9; i++) assert.equal((await b.admin('party/code', {})).statusCode, 200);
  await says((l) => s.call(`w/${b.code}/api/admin/party/code`, {}, b.cookie, l), /Demasiados intentos/, /Too many attempts/);

  // invitados por minuto desde la misma red (uno ya ha entrado)
  const invite = store.state.party.code;
  for (let i = 1; i < 40; i++) assert.equal((await s.call(`p/${invite}/api/join`, { name: 'Invitado ' + i })).statusCode, 200);
  await says((l) => s.call(`p/${invite}/api/join`, { name: 'Uno más' }, '', l), /Espera un minuto/, /Wait a minute/);
  assert.ok(p.code !== invite);
});

test('el registro no apunta la IP ni lo que se busca, tampoco con el nivel info', async (t) => {
  const level = process.env.LOG_LEVEL;
  process.env.LOG_LEVEL = 'info';
  t.after(() => { if (level === undefined) delete process.env.LOG_LEVEL; else process.env.LOG_LEVEL = level; });
  const s = await setup(t);
  const h = await s.host();
  s.tenant(h.code).party.farewellFor = () => { throw new Error('fallo de prueba'); };
  assert.equal((await s.call(`w/${h.code}/api/party?secreto=1`, undefined, h.cookie)).statusCode, 500);
  const text = s.logs.join('');
  assert.match(text, /"url":"\/f\/w\/\w+\/api\/party"/);
  assert.match(text, /fallo de prueba/);
  assert.ok(!text.includes(IP));
  assert.ok(!text.includes('secreto'));
});

test('si falta la carpeta de un anfitrión, su panel se vuelve a crear', async (t) => {
  const s = await setup(t);
  const h = await s.host();
  await s.stop();
  await fs.rm(path.join(s.data, 'parties', h.code), { recursive: true });
  await s.restart();
  assert.equal((await s.call('panel/', undefined, h.cookie)).headers.location, '/f/cuenta/');
  assert.deepEqual((await s.ok('api/parties', {}, h.cookie)).json(), { code: h.code, url: 'https://example.org/f/panel/' });
  assert.ok(s.tenant(h.code));
  assert.equal((await h.admin('party/start', { name: PARTY })).statusCode, 200);
  await s.restart();
  assert.ok(s.tenant(h.code));
});
