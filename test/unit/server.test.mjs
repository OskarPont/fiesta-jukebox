import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { config, parseTrustProxy } from '../../src/config.js';
import { createApp } from '../../src/server.js';
import { makeAdminCookie } from '../../src/auth.js';
import { Store, DEFAULT_SETTINGS } from '../../src/store.js';
import { defaultPresets } from '../../src/presets.js';
import { Hub } from '../../src/sse.js';

const SECRET = 'secreto-de-prueba-de-32-caracteres!!';

async function makeApp(start = true) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fiesta-srv-'));
  const cfg = { ...config, MOCK: true, DATA_DIR: dir, ADMIN_KEY: 'clave-de-prueba-123456', COOKIE_SECRET: SECRET, TRUST_PROXY: parseTrustProxy('') };
  const r = await createApp(cfg);
  const admin = `fiesta_admin=${makeAdminCookie(SECRET)}`;
  if (start) await r.app.inject({ method: 'POST', url: '/fiesta/api/admin/party/start', headers: { cookie: admin, 'content-type': 'application/json' }, payload: '{}' });
  return { ...r, admin, cleanup: async () => { await r.app.close(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

test('empezar una fiesta valida los ajustes antes de aplicarlos', async () => {
  const { app, store, admin, cleanup } = await makeApp(false);
  const start = (settings) => app.inject({ method: 'POST', url: '/fiesta/api/admin/party/start', headers: { cookie: admin }, payload: { name: 'Cena', settings } });
  try {
    const before = { ...store.state.settings };
    for (const settings of [null, { ordering: 'fifo', maxQueuedPerGuest: 0 }, { toString: true }]) {
      assert.equal((await start(settings)).statusCode, 400);
      assert.ok(!store.state.party?.active);
      assert.deepEqual(store.state.settings, before);
    }
    const settings = { ordering: 'fifo', maxQueuedPerGuest: 2 };
    assert.equal((await start(settings)).statusCode, 200);
    assert.equal(store.state.party.active, true);
    assert.deepEqual(store.state.settings, { ...before, ...settings });
    assert.equal((await start({ ordering: 'votes' })).statusCode, 409);
    assert.equal(store.state.settings.ordering, 'fifo');
  } finally { await cleanup(); }
});

function presetRequest(app, admin) {
  return (method, suffix, payload) => app.inject({ method, url: '/fiesta/api/admin/presets' + suffix, headers: { cookie: admin, 'content-type': 'application/json' }, payload });
}

test('crear, editar, borrar y restaurar presets conserva la lista al recargar', async () => {
  const { app, store, admin, cleanup } = await makeApp(false);
  const request = presetRequest(app, admin);
  try {
    const factory = defaultPresets();
    const res = await request('POST', '', { name: '  Terraza  ', settings: { skipMode: 'direct' } });
    assert.equal(res.statusCode, 200);
    const id = res.json().at(-1).id;
    assert.ok(id);
    const preset = { id, name: 'Terraza', desc: '', settings: { ...DEFAULT_SETTINGS, skipMode: 'direct' } };
    assert.deepEqual(res.json(), [...factory, preset]);
    preset.desc = 'Al aire libre';
    preset.settings.allowExplicit = false;
    assert.deepEqual((await request('PUT', '/' + id, { desc: preset.desc, settings: { allowExplicit: false } })).json(), [...factory, preset]);
    const remaining = [...factory.slice(1), preset];
    assert.deepEqual((await request('DELETE', '/libre')).json(), remaining);
    store.flush();
    assert.deepEqual(new Store(store.dir).load().state.presets, remaining);
    assert.deepEqual((await request('POST', '/reset', {})).json(), factory);
  } finally { await cleanup(); }
});

test('los presets rechazan datos inválidos, ids desconocidos y más de 20 entradas', async () => {
  const { app, store, admin, cleanup } = await makeApp(false);
  const request = presetRequest(app, admin);
  try {
    for (const fields of [{ name: ' ' }, { name: 7 }, { name: 'x'.repeat(31) }, { name: ' LIBRE ' }, { desc: null }, { desc: 'x'.repeat(81) }, { settings: null }, { settings: [] }, { settings: { maxQueuedPerGuest: 0 } }, { settings: { extra: true } }, { extra: true }]) {
      assert.equal((await request('POST', '', { name: 'Nuevo', settings: {}, ...fields })).statusCode, 400);
      assert.equal((await request('PUT', '/casa', fields)).statusCode, 400);
    }
    assert.equal((await request('POST', '', { name: 'Nuevo' })).statusCode, 400);
    assert.equal((await request('POST', '', { settings: {} })).statusCode, 400);
    assert.equal((await request('POST', '/reset', { extra: true })).statusCode, 400);
    assert.equal((await request('DELETE', '/casa', { extra: true })).statusCode, 400);
    assert.equal((await request('PUT', '/ausente', {})).statusCode, 404);
    assert.equal((await request('DELETE', '/ausente')).statusCode, 404);
    assert.deepEqual(store.state.presets, defaultPresets());
    for (let i = 4; i < 20; i++) assert.equal((await request('POST', '', { name: 'Preset ' + i, settings: {} })).statusCode, 200);
    assert.equal((await request('POST', '', { name: 'Otro', settings: {} })).statusCode, 400);
    assert.equal(store.state.presets.length, 20);
  } finally { await cleanup(); }
});

test('el store carga presets de fábrica y sanea los ajustes guardados', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fiesta-presets-'));
  const store = new Store(dir);
  const load = (presets) => {
    fs.writeFileSync(store.file, JSON.stringify({ presets }));
    return store.load().state.presets;
  };
  try {
    assert.deepEqual(load(undefined), defaultPresets());
    assert.deepEqual(load({}), defaultPresets());
    assert.deepEqual(load([]), []);
    const preset = { id: 'uno', name: 'Uno', desc: '' };
    assert.deepEqual(load([{ ...preset, settings: { extra: true, allowExplicit: false } }]), [{ ...preset, settings: { ...DEFAULT_SETTINGS, allowExplicit: false } }]);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

const badJoin = (app, remoteAddress, xff) => app.inject({
  method: 'POST', url: '/fiesta/api/join', remoteAddress,
  headers: { 'content-type': 'application/json', ...(xff ? { 'x-forwarded-for': xff } : {}) },
  payload: JSON.stringify({ pin: 'xxxx', name: 'Intruso' }),
});

test('el PIN incorrecto conserva su código y usa el idioma solicitado', async () => {
  const { app, store, cleanup } = await makeApp();
  const pin = store.state.party.pin === '0000' ? '1111' : '0000';
  try {
    for (const [headers, message] of [[{}, 'Wrong PIN. Check the party screen or scan the QR code.'], [{ 'x-fiesta-lang': 'es', 'accept-language': 'en' }, 'PIN incorrecto. Míralo en la pantalla o en el QR.']]) {
      const res = await app.inject({ method: 'POST', url: '/fiesta/api/join', headers, payload: { name: 'Alex', pin } });
      assert.equal(res.statusCode, 403);
      assert.deepEqual(res.json(), { error: 'bad_pin', message });
    }
  } finally { await cleanup(); }
});

test('los avisos llevan `by` solo cuando se refieren a la canción de un invitado (#2)', () => {
  const hub = new Hub({ ctx: {}, hbMs: 60000 });
  clearInterval(hub.hb);
  const sent = [];
  hub.clients.add({ lang: 'es', res: { destroyed: false, writableEnded: false, write: (c) => sent.push(c) } });
  hub.toast('toast.add', { name: 'Laura', song: 'Fuego' }, 'add', 'g1');
  hub.toast('toast.join', { name: 'Pau' }, 'join');
  hub.clients.clear();
  const data = sent.map((c) => JSON.parse(/data: (.+)\n/.exec(c)[1]));
  assert.deepEqual(data[0], { text: 'Laura añadió Fuego', kind: 'add', by: 'g1' });
  assert.deepEqual(data[1], { text: 'Pau se ha unido', kind: 'join' });
});

test('TRUST_PROXY: valores', () => {
  assert.equal(parseTrustProxy(''), 'loopback,linklocal,uniquelocal');
  assert.equal(parseTrustProxy('false'), false);
  assert.equal(parseTrustProxy('2'), 2);
  assert.equal(parseTrustProxy('10.0.0.1'), '10.0.0.1');
});

test('un cliente directo no puede falsear su IP con X-Forwarded-For para saltarse el límite de PIN', async () => {
  const { app, cleanup } = await makeApp();
  try {
    for (let i = 0; i < 5; i++) assert.equal((await badJoin(app, '203.0.113.5', `198.51.100.${i}`)).statusCode, 403);
    const r = await badJoin(app, '203.0.113.5', '198.51.100.99');
    assert.equal(r.statusCode, 429, 'el sexto intento desde la misma IP real se bloquea');
  } finally { await cleanup(); }
});

test('detrás de un proxy privado se usa la IP real que añade el proxy, no la que inventa el cliente', async () => {
  const { app, cleanup } = await makeApp();
  try {
    for (let i = 0; i < 5; i++) assert.equal((await badJoin(app, '172.18.0.2', `1.2.3.${i}, 203.0.113.9`)).statusCode, 403);
    assert.equal((await badJoin(app, '172.18.0.2', '9.9.9.9, 203.0.113.9')).statusCode, 429);
    assert.equal((await badJoin(app, '172.18.0.2', '203.0.113.10')).statusCode, 403, 'otro cliente real sigue pudiendo intentarlo');
  } finally { await cleanup(); }
});

async function firstState(base, cookie, query = '') {
  const ac = new AbortController();
  const res = await fetch(`${base}/fiesta/api/events${query}`, { headers: { cookie }, signal: ac.signal });
  const reader = res.body.getReader();
  let buf = '';
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += Buffer.from(value).toString('utf8');
      const m = /event: state\ndata: (.+)\n\n/.exec(buf);
      if (m) return JSON.parse(m[1]);
    }
  } finally { ac.abort(); }
  throw new Error('sin estado');
}

test('el anfitrión puede usar la vista de invitado en el mismo navegador (?view=guest)', async () => {
  const { app, admin, store, cleanup } = await makeApp();
  try {
    const pin = store.state.party.pin;
    const j = await app.inject({ method: 'POST', url: '/fiesta/api/join', headers: { 'content-type': 'application/json' }, payload: JSON.stringify({ pin, name: 'Anfitrión' }) });
    assert.equal(j.statusCode, 200);
    const guest = j.cookies.find((c) => c.name === 'fiesta_guest');
    const both = `${admin}; fiesta_guest=${guest.value}`;
    const base = await app.listen({ port: 0, host: '127.0.0.1' });
    const asGuest = await firstState(base, both, '?view=guest');
    assert.equal(asGuest.me?.name, 'Anfitrión');
    assert.equal(asGuest.isAdmin, false);
    assert.equal(asGuest.admin, undefined, 'la vista de invitado no lleva datos de admin');
    const asAdmin = await firstState(base, both);
    assert.equal(asAdmin.isAdmin, true);
    assert.deepEqual(asAdmin.admin.presets, defaultPresets());
    const noGuest = await fetch(`${base}/fiesta/api/events?view=guest`, { headers: { cookie: admin } });
    assert.equal(noGuest.status, 401, 'con ?view=guest hace falta sesión de invitado');
  } finally { await cleanup(); }
});

test('el modo personal no enseña las páginas del modo público', async () => {
  const { app, cleanup } = await makeApp(false);
  try {
    for (const page of ['inicio', 'unirse', 'cuenta', 'conectar', 'privacidad', 'estadisticas']) for (const end of ['', '/', '/index.html']) {
      assert.equal((await app.inject('/fiesta/' + page + end)).statusCode, 404, page + end);
    }
  } finally { await cleanup(); }
});
