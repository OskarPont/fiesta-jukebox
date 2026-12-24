// Un servidor público con cuentas, correo y reloj simulados, para las pruebas de privacidad y de plazos.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { config } from '../../src/config.js';
import { createPublicApp } from '../../src/public.js';

const origin = 'https://example.org';
export const KEY = 'server-key-for-tests-123';
export const HOST = 'zoraida@example.org', PARTY = 'Verbena Inconfundible', GUEST = 'Hermenegilda', IP = '198.51.100.77';

export async function setup(t, extra = {}) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'privacy-'));
  const pages = path.join(dir, 'pages'), data = path.join(dir, 'data');
  for (const page of ['assets', 'estadisticas', 'privacidad']) await fs.mkdir(path.join(pages, page), { recursive: true });
  for (const page of ['estadisticas', 'privacidad']) await fs.writeFile(path.join(pages, page, 'index.html'), '<!doctype html>' + page);
  const box = [], logs = [];
  let clock = Date.now();
  const cfg = { ...config, ACCOUNTS: true, MOCK: true, SECURE: true, BASE_PATH: '/f', PUBLIC_URL: origin + '/f', ORIGIN: origin,
    DATA_DIR: data, PUBLIC_DIR: pages, COOKIE_SECRET: 'test-cookie-secret', ADMIN_KEY: KEY, ...extra };
  let service;
  const start = async (change = {}) => { await service?.close(); service = await createPublicApp({ ...cfg, ...change }, { mail: (m) => box.push(m), now: () => clock, logger: true, logStream: { write: (line) => logs.push(line) } }); };
  await start();
  t.after(async () => { await service.close(); await fs.rm(dir, { recursive: true, force: true }); });
  const call = (url, payload, cookie = '', headers = {}) => service.app.inject({ method: payload ? 'POST' : 'GET', url: '/f/' + url, payload,
    headers: { cookie, origin, ...headers }, remoteAddress: IP });
  const ok = async (...args) => { const r = await call(...args); assert.equal(r.statusCode, 200, args[0] + ' ' + r.body); return r; };
  const cookieOf = (r) => r.headers['set-cookie'].split(';')[0];
  /** Un anfitrión con su espacio y un Spotify simulado conectado. */
  async function host(email = HOST) {
    await ok('api/account/register', { email });
    const cookie = cookieOf(await ok('api/account/finish', { password: 'distinct-test-password', token: box.at(-1).url.split('=').at(-1) }));
    const r = await call('api/parties', {}, cookie);
    if (r.statusCode !== 200) return { cookie, denied: r };
    const { code } = r.json();
    attach(code);
    const h = { cookie, code, admin: (route, body) => ok(`w/${code}/api/admin/${route}`, body, h.cookie),
      login: async () => { h.cookie = cookieOf(await ok('api/account/login', { email, password: 'distinct-test-password' })); } };
    return h;
  }
  function attach(code) {
    const { spotify, mock } = service.tenants.get(code);
    spotify.relay.attach(async (rpc) => {
      const res = await mock.http(rpc.url, { method: rpc.method, headers: { authorization: 'Bearer mock-access-0' }, body: rpc.body });
      spotify.relay.answer(rpc.id, { status: res.status, body: await res.text() });
    });
  }
  return { call, ok, cookieOf, host, attach, logs, pages, restart: start, listen: async () => (await service.app.listen({ host: '127.0.0.1', port: 0 })) + '/f/', stop: () => service.close(), tenant: (code) => service.tenants.get(code),
    /** Pasan `hours` horas y se aplican los plazos, como hace el servidor cada diez minutos. */
    later: async (hours) => { clock += hours * 3600000; await service.expire(); },
    /** Pasan `hours` horas y todavía no ha tocado limpiar: lo caducado tiene que dejar de valer igual. */
    skip: (hours) => { clock += hours * 3600000; }, data: path.join(data, 'accounts-v1') };
}
export async function join(s, invite, name = GUEST) {
  const cookie = s.cookieOf(await s.ok(`p/${invite}/api/join`, { name }));
  return { cookie, api: (route, body) => s.call(`p/${invite}/api/${route}`, body, cookie) };
}
export async function filesIn(dir) {
  const entries = await fs.readdir(dir, { recursive: true, withFileTypes: true });
  return Promise.all(entries.filter((e) => e.isFile()).map(async (e) => ({ name: e.name, text: await fs.readFile(path.join(e.parentPath, e.name), 'latin1') })));
}
