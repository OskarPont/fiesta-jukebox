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
  await page.waitForURL('**/panel/');
  await page.getByRole('button', { name: 'Perfil', exact: true }).first().waitFor();
  await click('Listo, siguiente');
  await click('Listo, siguiente');
  await page.getByLabel('Client ID', { exact: true }).fill('mock');
  await click('Listo, siguiente');
  const returned = page.waitForResponse(r => r.url() === base + '/panel/' && r.request().isNavigationRequest());
  await click('Conectar Spotify');
  assert.ok((await returned).ok());
  await page.waitForURL('**/panel/');
  await page.getByRole('button', { name: 'Perfil', exact: true }).first().waitFor();
  await page.waitForFunction(async () => {
    const root = document.querySelector('meta[name=fiesta-base]').content;
    return (await (await fetch(root + 'api/admin/status')).json()).spotify.connected;
  }, null, { timeout: 15000 });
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
  const workspace = await second.evaluate(() => new URL(document.querySelector('meta[name=fiesta-base]').content, location.href).href);
  const post = (route, data) => other.request.post(workspace + 'api/' + route, { data, headers: { origin } });
  const { party } = await (await post('admin/party/start', { name: 'Noche de verano' })).json();
  const invite = base + '/p/' + party.code;
  assert.ok((await other.request.post(invite + '/api/join', { data: { name: 'Alex' }, headers: { origin } })).ok());
  const guest = await browser.newPage({ locale: 'es-ES' });
  await guest.goto(base + '/inicio/');
  await guest.getByLabel('Código de fiesta').fill(party.code.toUpperCase());
  await guest.getByRole('button', { name: 'Entrar en una fiesta' }).click();
  await guest.waitForURL(invite + '/');
  await guest.getByLabel('Tu nombre').fill('Pat');
  assert.equal(await guest.getByLabel('PIN de la fiesta').count(), 0);
  await guest.getByRole('button', { name: 'Entrar', exact: true }).click();
  await guest.getByRole('button', { name: 'Entendido' }).click();
  const tv = await other.newPage();
  await tv.goto(workspace + 'pantalla/');
  await tv.getByText('Noche de verano').first().waitFor();
  await tv.getByText(party.code, { exact: true }).waitFor();
  await click('Cerrar todas las sesiones');
  await tv.getByText(/Abre esta pantalla desde el panel/).waitFor({ timeout: 12000 });
  assert.ok((await other.request.get(invite + '/api/me')).ok());
  await second.waitForURL(base + '/cuenta/', { timeout: 12000 });
  await second.getByText('Crear cuenta').waitFor();
  await other.close();
  await page.getByText('Crear cuenta').waitFor();
  await address();
  await pass(password);
  await click('Ir al panel');
  await page.waitForURL('**/panel/');
  await page.getByRole('button', { name: 'Perfil', exact: true }).first().waitFor();
  await page.locator('#sec-party').getByText(party.code, { exact: true }).waitFor();
  await page.locator('#sec-party').screenshot({ path: 'test/shots/event-code.png' });
  const pending = await browser.newPage({ locale: 'es-ES' });
  await pending.goto(invite + '/');
  await pending.getByLabel('Tu nombre').fill('Rita');
  await click('Cambiar código');
  const rotation = page.waitForResponse(r => r.url().endsWith('/api/admin/party/code'));
  await page.getByRole('alertdialog').getByRole('button', { name: 'Cambiar código' }).click();
  const { code } = await (await rotation).json();
  await page.locator('#sec-party').getByText(code, { exact: true }).waitFor();
  assert.equal((await context.request.get(invite + '/')).status(), 410);
  await pending.getByRole('button', { name: 'Entrar', exact: true }).click();
  await pending.getByText('El código ha cambiado. Pide el nuevo al anfitrión.').waitFor();
  await pending.getByRole('link', { name: 'Entrar en una fiesta' }).click();
  await pending.waitForURL(base + '/inicio/');
  await pending.close();
  assert.ok((await guest.request.get(invite + '/api/me')).ok());
  await guest.reload();
  await guest.getByRole('button', { name: 'Pon una canción' }).first().waitFor({ timeout: 10000 });
  const archived = page.waitForResponse(workspace + 'api/admin/history/' + party.id);
  assert.ok((await context.request.post(workspace + 'api/admin/party/stop', { data: {}, headers: { origin } })).ok());
  assert.ok((await archived).ok());
  await guest.getByText('La fiesta ha terminado. ¡Gracias por venir!').first().waitFor();
  const ended = await guest.goto(invite + '/');
  assert.equal(ended.status(), 410);
  await guest.getByText('Esta fiesta ha terminado.').waitFor();
  await guest.getByRole('link', { name: 'Entrar en otra fiesta' }).click();
  await guest.waitForURL(base + '/inicio/');
  await guest.close();
  await context.clearCookies();
  await page.goto(base + '/cuenta/');
  await click('¿Has olvidado tu contraseña?');
  await address();
  await click('Enviar enlace de recuperación');
  await page.getByRole('status').waitFor();
  await page.goto(mail.at(-1).url);
  await pass('new-browser-pass');
  const resumed = page.waitForResponse(r => r.url().startsWith(workspace + 'api/admin/relay/') && r.request().method() === 'POST');
  await click('Guardar contraseña');
  assert.ok((await resumed).ok());
  await page.waitForURL('**/panel/');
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
