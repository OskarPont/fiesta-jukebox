import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { RelayHub, RelaySpotify } from '../../src/relay.js';
import { friendlyError } from '../../src/spotify.js';
import { tr } from '../../src/i18n.js';
import { config } from '../../src/config.js';
import { createPublicApp } from '../../src/public.js';

const req = { method: 'GET', url: 'https://api.spotify.com/v1/me' };

test('el canal reciente recibe la petición y al cerrar rechaza las pendientes', async () => {
  const hub = new RelayHub(10);
  await assert.rejects(hub.request(req), { kind: 'host_offline' });
  hub.attach(() => {});
  await assert.rejects(hub.request(req), { kind: 'host_offline' });
  let message;
  const close = hub.attach(rpc => { message = rpc; });
  const result = hub.request(req);
  assert.deepEqual(message, { ...req, id: message.id, body: undefined });
  assert.equal(hub.answer(message.id, { status: 429, body: 'busy', retryAfter: '5' }), true);
  const response = await result;
  assert.equal(response.status, 429);
  assert.equal(response.ok, false);
  assert.equal(response.headers.get('Retry-After'), '5');
  assert.equal(await response.text(), 'busy');
  assert.equal(hub.answer(message.id, { status: 204 }), false);
  const pending = hub.request(req);
  close();
  await assert.rejects(pending, { kind: 'host_offline' });
  assert.equal(hub.pending.size, 0);
  await assert.rejects(hub.request({ ...req, url: 'https://accounts.spotify.com/api/token' }), { kind: 'bad_request' });
});

test('Spotify interpreta las respuestas del navegador', async () => {
  const relay = new RelayHub();
  const sp = new RelaySpotify({ relay });
  await assert.rejects(sp.me(), { kind: 'host_offline' });
  let answer;
  relay.attach(rpc => relay.answer(rpc.id, answer));
  answer = { status: 200, body: '{"id":"host"}' };
  assert.deepEqual(await sp.me(), { id: 'host' });
  answer = { status: 204 };
  assert.equal(await sp.pause(), null);
  answer = { status: 401 };
  await assert.rejects(sp.me(), { kind: 'disconnected' });
  answer = { status: 429, retryAfter: '7' };
  await assert.rejects(sp.me(), { kind: 'rate_limited', retryAfterMs: 7000 });
  assert.equal(sp.tokens, null);
  assert.equal(sp.creds, null);
  const key = friendlyError({ kind: 'host_offline' });
  assert.match(tr('en', key), /host needs to keep fiesta open/);
  assert.match(tr('es', key), /anfitrión debe mantener fiesta abierta/);
});

test('el relay comprueba la cookie de su fiesta y nunca guarda credenciales', async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'fiesta-relay-'));
  const { app, close } = await createPublicApp({ ...config, MOCK: true, BASE_PATH: '/test',
    PUBLIC_URL: 'http://localhost/test', DATA_DIR: dir, COOKIE_SECRET: 'secret' });
  t.after(async () => { await close(); await fs.rm(dir, { recursive: true, force: true }); });
  const create = () => app.inject({ method: 'POST', url: '/test/api/parties', payload: {} });
  const a = await create(), b = await create();
  const code = a.json().code;
  const request = (route, method, res, payload) => app.inject({ url: '/test/p/' + code + '/api/' + route, method,
    headers: { cookie: res.headers['set-cookie'].split(';')[0] }, payload });
  const answer = (res, body) => request('admin/relay/expired', 'POST', res, body);
  assert.equal((await answer(b, { status: 200 })).statusCode, 401);
  assert.equal((await answer(a, { status: 200 })).statusCode, 404);
  assert.equal((await answer(a, { status: 700 })).statusCode, 400);
  assert.equal((await answer(a, { status: 200, body: 'x'.repeat(198 * 1024) })).statusCode, 404);
  for (const route of ['spotify/login', 'spotify/callback?code=mock-code']) {
    assert.equal((await request(route, 'GET', a)).statusCode, 404);
  }
  for (const route of ['credentials', 'disconnect']) {
    assert.equal((await request('admin/spotify/' + route, 'POST', a, {})).statusCode, 404);
  }
  const status = (await request('admin/status', 'GET', a)).json().spotify;
  assert.equal(status.mode, 'relay');
  assert.equal(status.redirectUri, 'http://localhost/test/conectar/');
  assert.equal(status.connected, false);
  const files = await fs.readdir(path.join(dir, 'parties', code));
  for (const name of ['spotify.json', 'config.json']) assert.ok(!files.includes(name));
});

test('la búsqueda no repite la misma canción de discos distintos (#119)', async () => {
  const relay = new RelayHub();
  const track = (id, name, artist, explicit = false) => ({ id, name, artists: [{ name: artist }], explicit, album: { name: 'Disco ' + id, images: [] }, duration_ms: 157000 });
  relay.attach(rpc => relay.answer(rpc.id, { status: 200, body: JSON.stringify({ tracks: { items: [
    track('1', 'DESPECHÁ', 'ROSALÍA', true), track('2', 'Despechá', 'ROSALÍA', true), null, track('3', 'DESPECHÁ RMX', 'ROSALÍA', true),
    track('4', 'DESPECHÁ', 'Otra banda', true), track('5', 'DESPECHÁ', 'ROSALÍA'),
  ] } }) }));
  const found = await new RelaySpotify({ relay }).search('despecha');
  assert.deepEqual(found.map(t => t.trackId), ['1', '3', '4', '5']);
});
