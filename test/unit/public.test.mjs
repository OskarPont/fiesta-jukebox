import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { config } from '../../src/config.js';
import { createPublicApp, generateCode, validCode, hostKey, tenantConfig } from '../../src/public.js';

test('códigos y claves', () => {
  const code = generateCode();
  assert.ok(validCode(code) && validCode(code.toUpperCase()));
  for (const bad of ['abcdefg', 'abcde1', '../abc', 'abcdef\n']) assert.equal(validCode(bad), false);
  assert.equal(hostKey('secret', code), hostKey('secret', code.toUpperCase()));
  assert.notEqual(hostKey('other', code), hostKey('secret', code));
  assert.notEqual(tenantConfig(config, code).COOKIE_SECRET, hostKey(config.COOKIE_SECRET, code));
});

async function setup(t, max = 200) {
  const data = await fs.mkdtemp(path.join(os.tmpdir(), 'public-test-'));
  const cfg = { ...config, MOCK: true, BASE_PATH: '/test', PUBLIC_URL: 'http://localhost/test',
    COOKIE_SECRET: 'test-secret', DATA_DIR: data, MAX_HOSTS: max };
  let service = await createPublicApp(cfg);
  const ip = '192.0.2.111';
  t.after(async () => {
    try {
      await service.close();
      for (const file of await fs.readdir(data, { recursive: true, withFileTypes: true })) {
        if (!file.isFile()) continue;
        const contents = await fs.readFile(path.join(file.parentPath, file.name), 'utf8');
        if (file.name === 'tenant.json') assert.deepEqual(Object.keys(JSON.parse(contents)), ['createdAt']);
        assert.doesNotMatch(contents, /\b(?:\d{1,3}\.){3}\d{1,3}\b|::1/);
      }
    } finally { await fs.rm(data, { recursive: true, force: true }); }
  });
  const request = (url, method = 'GET', payload, cookie = '') =>
    service.app.inject({ method, url: '/test' + url, payload, headers: { cookie }, remoteAddress: ip });
  const createWith = headers => service.app.inject({ method: 'POST', url: '/test/api/parties', payload: '{}', headers });
  const create = () => request('/api/parties', 'POST', {});
  const attach = code => {
    const { spotify, mock } = service.tenants.get(code);
    spotify.relay.attach(async rpc => {
      const res = await mock.http(rpc.url, { method: rpc.method, headers: { authorization: 'Bearer mock-access-0' }, body: rpc.body });
      spotify.relay.answer(rpc.id, { status: res.status, body: await res.text() });
    });
  };
  return { request, create, createWith, attach, restart: async () => { await service.close(); service = await createPublicApp(cfg); } };
}

test('dos fiestas aisladas y recuperables', async t => {
  const { request, create, attach, restart } = await setup(t, 2);
  const [a, b] = await Promise.all([create(), create()]);
  const party = res => {
    assert.equal(res.statusCode, 200, res.body);
    const { code, hostKey, url } = res.json();
    assert.equal(url, 'http://localhost/test/p/' + code + '/admin/');
    assert.equal(res.cookies[0].path, '/test/p/' + code);
    const cookie = res.headers['set-cookie'].split(';')[0];
    const api = (path, method, body, session = cookie) => request('/p/' + code + '/api/' + path, method, body, session);
    return { code, hostKey, cookie, api };
  };
  const A = party(a), B = party(b);
  assert.notEqual(A.code, B.code);
  const full = await create();
  assert.equal(full.statusCode, 429);
  assert.equal(full.json().error, 'full');
  assert.equal((await B.api('admin/status', 'GET', undefined, A.cookie)).statusCode, 401);
  const start = await A.api('admin/party/start', 'POST', { name: 'Alpha', settings: { addCooldownSec: 77 } });
  assert.equal(start.statusCode, 200, start.body);
  const pin = start.json().party.pin;
  await B.api('admin/party/start', 'POST', { name: 'Beta' });
  assert.equal((await B.api('party')).json().name, 'Beta');
  assert.notEqual((await B.api('admin/status')).json().settings.addCooldownSec, 77);
  const guest = { name: 'G', pin };
  const joined = await A.api('join', 'POST', guest);
  const guestCookie = joined.headers['set-cookie'].split(';')[0];
  assert.equal((await A.api('me', 'GET', undefined, guestCookie)).statusCode, 200);
  attach(A.code);
  const results = await A.api('search?q=luna', 'GET', undefined, guestCookie);
  const track = results.json().results[0];
  const queued = await A.api('queue', 'POST', { uri: track.uri }, guestCookie);
  assert.equal(queued.json().item.name, track.name);
  const otherState = (await B.api('_mock/state')).json().state;
  assert.deepEqual(otherState.queue, []);
  assert.notEqual(otherState.nowPlaying, track.name);
  assert.equal((await B.api('me', 'GET', undefined, guestCookie)).statusCode, 401);
  assert.equal((await B.api('join', 'POST', guest)).statusCode, 403);
  assert.equal((await request('/p/' + A.code.toUpperCase() + '/api/party')).json().name, 'Alpha');
  assert.deepEqual((await request('/api/parties/' + A.code.toUpperCase())).json(), { exists: true });
  assert.equal((await request('/p/000000/api/party')).json().error, 'no_party');
  const missing = await request('/p/000000/?lang=es');
  assert.equal(missing.statusCode, 404);
  assert.equal(missing.body, 'Esta fiesta no existe.');
  assert.equal((await request('/admin/')).statusCode, 404);
  await restart();
  assert.equal((await A.api('admin/login', 'POST', { key: A.hostKey }, '')).statusCode, 200);
  assert.equal((await A.api('party')).json().name, 'Alpha');
});

test('límites por IP', async t => {
  const { create, createWith, request } = await setup(t);
  assert.equal((await createWith({ origin: 'https://other.example', 'content-type': 'application/json' })).statusCode, 403);
  assert.equal((await createWith({ 'content-type': 'text/plain' })).statusCode, 415);
  for (let i = 0; i < 5; i++) assert.equal((await create()).statusCode, 200);
  assert.equal((await create()).statusCode, 429);
  for (let i = 0; i < 20; i++) assert.equal((await request('/api/parties/000000')).statusCode, 404);
  assert.equal((await request('/api/parties/000000')).statusCode, 429);
});

