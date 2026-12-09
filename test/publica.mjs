import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium, webkit } from 'playwright';
import { AxeBuilder } from '@axe-core/playwright';
import { startPublicDemo } from '../scripts/demo.mjs';

const shots = new URL('./shots-publica/', import.meta.url);
await fs.mkdir(shots, { recursive: true });
const demo = await startPublicDemo({ port: 3198 });
let browser;
try {
  browser = await ({ chromium, webkit }[process.env.PW || 'chromium']).launch();
  const page = async () => (await browser.newContext({ locale: 'en-US' })).newPage();
  const host = async name => {
    const panel = await page();
    await panel.goto(demo.base + '/');
    const created = panel.waitForResponse(r => r.url().endsWith('/api/parties'));
    await panel.getByRole('button', { name: 'Create a party' }).click();
    const { code } = await (await created).json();
    await panel.getByText('Your party code').waitFor();
    if (name === 'Alpha') await panel.screenshot({ path: fileURLToPath(new URL('home-created.png', shots)) });
    await panel.getByRole('link', { name: 'Go to my party' }).click();
    await panel.getByRole('link', { name: 'Connect Spotify', exact: true }).click();
    await panel.getByRole('button', { name: 'New party', exact: true }).last().click();
    await panel.getByLabel('Party name').fill(name);
    const started = panel.waitForResponse(r => r.url().endsWith('/api/admin/party/start'));
    await panel.getByRole('button', { name: 'Start party', exact: true }).click();
    const { party } = await (await started).json();
    const base = demo.base + '/p/' + code;
    const tv = await panel.context().newPage();
    await tv.goto(base + '/pantalla/');
    await tv.getByAltText('Scan this QR code to join the party').waitFor();
    return { panel, tv, base, code, pin: party.pin };
  };
  const landing = await page();
  await landing.goto(demo.base + '/');
  for (const width of [320, 1440]) {
    await landing.setViewportSize({ width, height: 900 });
    await landing.getByLabel('Party code').waitFor();
    await landing.evaluate(() => document.fonts.ready);
    assert.deepEqual((await new AxeBuilder({ page: landing }).analyze()).violations.map(v => v.id), []);
    assert.ok(await landing.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await landing.screenshot({ path: fileURLToPath(new URL('home-' + width + '.png', shots)) });
  }
  await landing.getByLabel('Party code').fill('000000');
  await landing.getByRole('button', { name: 'Join a party' }).click();
  await landing.getByRole('alert').filter({ hasText: 'This party does not exist.' }).waitFor();

  const A = await host('Alpha'), B = await host('Beta');
  // WebKit comparte conexiones entre contextos y admite 6 por servidor: con 6 canales SSE abiertos
  // (dos paneles, dos TV, dos invitados) la búsqueda se queda esperando. En producción va por HTTP/2.
  await B.panel.close();
  await landing.getByLabel('Party code').fill(A.code.toUpperCase());
  await landing.getByRole('button', { name: 'Join a party' }).click();
  await landing.getByLabel('Party PIN').fill(A.pin);
  const guestB = await page();
  await guestB.goto(B.base + '/?p=' + B.pin);
  for (const guest of [landing, guestB]) {
    await guest.getByLabel('Your name').fill('Alex');
    await guest.getByRole('button', { name: 'Join', exact: true }).click();
    await guest.getByRole('button', { name: 'Got it' }).click();
  }
  await landing.getByRole('button', { name: 'Add a song' }).click();
  await landing.getByPlaceholder('Song or artist').fill('luna');
  // como en rediseno.mjs: esperar a que haya resultados antes de pulsar uno
  await landing.getByRole('option').first().waitFor({ timeout: 5000 });
  const [queued] = await Promise.all([
    landing.waitForResponse(r => r.url().endsWith('/api/queue') && r.request().method() === 'POST', { timeout: 5000 }),
    landing.locator('[role=option][aria-disabled=false]').first().click(),
  ]);
  const { item } = await queued.json();
  await A.tv.getByText(item.name, { exact: true }).first().waitFor();
  assert.equal(await B.tv.getByText(item.name, { exact: true }).count(), 0);
  await A.panel.goto(B.base + '/admin/');
  await A.panel.locator('input[type=password]').waitFor();
  await A.panel.goto(B.base + '/pantalla/');
  await A.panel.getByRole('link', { name: 'Go to host panel' }).waitFor();
} finally {
  await browser?.close();
  await demo.stop();
}

