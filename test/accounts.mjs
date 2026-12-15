import { chromium, webkit } from 'playwright';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { config } from '../src/config.js';
import { createPublicApp } from '../src/public.js';
import { AxeBuilder } from '@axe-core/playwright';

await fs.mkdir(new URL('./shots/', import.meta.url), { recursive: true });
const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'fiesta-browser-'));
const origin = 'http://127.0.0.1:3288';
const base = origin + '/fiesta';
const mail = [];
const { app, close } = await createPublicApp(
  {
    ...config,
    BASE_PATH: '/fiesta',
    ORIGIN: origin,
    PUBLIC_URL: base,
    DATA_DIR: dir,
    SECURE: false,
    ACCOUNTS: true,
    MOCK: true,
    COOKIE_SECRET: 'local-browser-test-secret',
  },
  { mail: (m) => mail.push(m) },
);
await app.listen({ host: '127.0.0.1', port: 3288 });
const engine = process.env.PW === 'webkit' ? webkit : chromium;
let browser;
try {
  browser = await engine.launch();
  const context = await browser.newContext({ locale: 'es-ES', viewport: { width: 320, height: 780 } });
  const page = await context.newPage();
  page.setDefaultTimeout(9000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const click = (name) => page.getByRole('button', { name, exact: true }).last().click();
  const email = 'browser@example.org',
    password = 'browser-password';
  const address = () => page.locator('input[type=email]:visible').first().fill(email);
  const pass = (value) => page.locator('input[type=password]').fill(value);
  async function check() {
    const report = await new AxeBuilder({ page }).analyze();
    assert.deepEqual(
      report.violations.map((v) => v.id),
      [],
    );
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
  await page.goto(base + '/cuenta/');
  await page.getByText('Crear cuenta').waitFor();
  await check();
  await page.screenshot({ path: 'test/shots/account-320.png', fullPage: true });
  await click('Crear cuenta');
  await address();
  await click('Enviar enlace de verificación');
  await page.getByRole('status').waitFor();
  await page.goto(mail.at(-1).url);
  await pass(password);
  await click('Guardar contraseña');
  await page.waitForURL('**/admin/');
  await page.getByRole('button', { name: 'Perfil', exact: true }).first().waitFor();
  await page.goto(base + '/cuenta/?profile=1');
  await page.getByText(email).waitFor();
  await check();
  const other = await browser.newContext({ locale: 'es-ES' });
  const second = await other.newPage();
  await second.goto(base + '/cuenta/');
  await second.locator('input[type=email]').fill(email);
  await second.locator('input[type=password]').fill(password);
  await second.getByRole('button', { name: 'Ir al panel' }).click();
  await second.getByRole('button', { name: 'Perfil', exact: true }).first().waitFor();
  const workspace = new URL('../', second.url()).href;
  const post = (route, data) => other.request.post(workspace + 'api/' + route, { data, headers: { origin } });
  const { party } = await (await post('admin/party/start', { name: 'Test event' })).json();
  assert.ok((await post('join', { pin: party.pin, name: 'Alex' })).ok());
  const tv = await other.newPage();
  await tv.goto(workspace + 'pantalla/');
  await tv.getByText('Test event').first().waitFor();
  await click('Cerrar todas las sesiones');
  await tv.getByText(/Esta pantalla muestra el PIN/).waitFor({ timeout: 12000 });
  assert.ok((await other.request.get(workspace + 'api/me')).ok());
  await second.waitForURL(base + '/cuenta/', { timeout: 12000 });
  await second.getByText('Crear cuenta').waitFor();
  await other.close();
  await page.getByText('Crear cuenta').waitFor();
  await address();
  await pass(password);
  await click('Ir al panel');
  await page.waitForURL('**/admin/');
  await page.getByRole('button', { name: 'Perfil', exact: true }).first().waitFor();
  assert.ok((await context.request.post(workspace + 'api/admin/party/stop', { data: {}, headers: { origin } })).ok());
  await context.clearCookies();
  await page.goto(base + '/cuenta/');
  await click('¿Has olvidado tu contraseña?');
  await address();
  await click('Enviar enlace de recuperación');
  await page.getByRole('status').waitFor();
  await page.goto(mail.at(-1).url);
  await pass('new-browser-pass');
  await click('Guardar contraseña');
  await page.waitForURL('**/admin/');
  await page.getByRole('button', { name: 'Perfil', exact: true }).first().waitFor();
  await page.goto(base + '/cuenta/?profile=1');
  await pass('changed-browser-pass');
  await click('Guardar contraseña');
  await page.getByRole('status').waitFor();
  const dashboard = await context.newPage();
  await dashboard.goto(workspace + 'admin/');
  await dashboard.getByRole('button', { name: 'Perfil', exact: true }).first().waitFor();
  await page.locator('summary').click();
  await page.locator('details input').fill(email);
  await click('Borrar mi cuenta');
  await dashboard.waitForURL(base + '/cuenta/', { timeout: 12000 });
  await page.getByText('Crear cuenta').waitFor();
  assert.deepEqual(errors, []);
  console.log(engine.name(), 'account lifecycle passed');
} finally {
  await browser?.close();
  await close();
  await fs.rm(dir, { recursive: true, force: true });
}
