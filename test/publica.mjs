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
  const traffic = [], secrets = new Set();
  const watch = ctx => ctx.on('request', req => {
    if (new URL(req.url()).origin === new URL(demo.base).origin) {
      // si la pestaña se cierra antes de leer todas las cabeceras, valen las ya conocidas
      const data = [req.url(), req.headers(), req.postData()];
      traffic.push(req.allHeaders().then(headers => JSON.stringify([data[0], headers, data[2]]), () => JSON.stringify(data)));
    }
  });
  const host = async name => {
    const panel = await page();
    watch(panel.context());
    await panel.goto(demo.base + '/');
    const created = panel.waitForResponse(r => r.url().endsWith('/api/parties'));
    await panel.getByRole('button', { name: 'Create a party' }).click();
    const { code } = await (await created).json();
    await panel.getByText('Your party code').waitFor();
    if (name === 'Alpha') await panel.screenshot({ path: fileURLToPath(new URL('home-created.png', shots)) });
    await panel.getByRole('link', { name: 'Go to my party' }).click();
    const connect = panel.getByRole('button', { name: 'Connect Spotify', exact: true });
    await connect.click();
    const clientId = 'test-client-id-' + name;
    secrets.add(clientId);
    await panel.getByLabel('Client ID', { exact: true }).fill(clientId);
    const callback = panel.waitForRequest(req => new URL(req.url()).pathname.endsWith('/conectar/'));
    await connect.click();
    await callback;
    await panel.waitForFunction(() => location.pathname.endsWith('/admin/') && localStorage.getItem('fiesta.spotify'));
    const tokens = await panel.evaluate(() => JSON.parse(localStorage.getItem('fiesta.spotify')));
    secrets.add(tokens.accessToken); secrets.add(tokens.refreshToken);
    await panel.getByRole('button', { name: 'New party', exact: true }).last().click();
    await panel.getByLabel('Party name').fill(name);
    const started = panel.waitForResponse(r => r.url().endsWith('/api/admin/party/start'));
    await panel.getByRole('button', { name: 'Start party', exact: true }).click();
    const { party } = await (await started).json();
    const base = demo.base + '/p/' + code;
    const context = panel.context();
    const tv = await context.newPage();
    await panel.close();
    await tv.goto(base + '/pantalla/');
    await tv.getByAltText('Scan this QR code to join the party').waitFor();
    return { context, tv, base, code, pin: party.pin };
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

  const A = await host('Alpha');
  const B = await host('Beta');
  // Se dejan libres conexiones HTTP/1 para los invitados mientras no se usa la segunda TV.
  await B.tv.goto('about:blank');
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
  await guestB.close();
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
  await B.tv.goto(B.base + '/pantalla/');
  await B.tv.getByAltText('Scan this QR code to join the party').waitFor();
  assert.equal(await B.tv.getByText(item.name, { exact: true }).count(), 0);
  await A.tv.waitForFunction(() => typeof window.fiestaMockRpc === 'function');
  let forbiddenRequests = 0;
  A.tv.on('request', req => { if (req.method() === 'DELETE') forbiddenRequests++; });
  const blocked = await A.tv.evaluate(() => window.fiestaMockRpc({ method: 'DELETE', url: 'https://api.spotify.com/v1/me' }));
  assert.equal(blocked.status, 403);
  assert.match(blocked.body, /blocked by fiesta relay/);
  assert.equal(forbiddenRequests, 0);
  await A.tv.waitForFunction(async base => {
    const { mock } = await (await fetch(base + '/api/_mock/state')).json();
    return mock.playing;
  }, A.base);
  await A.tv.close();
  const input = landing.getByPlaceholder('Song or artist');
  if (!(await input.isVisible())) await landing.getByRole('button', { name: 'Add a song' }).click();
  await input.fill('offline');
  await landing.getByText('The host needs to keep fiesta open on their computer or TV for the music to play.').waitFor();
  // Con HTTP/1 (solo en local) WebKit admite 6 conexiones por servidor y cada página del anfitrión abre dos SSE
  // (estado y relé): se libera la TV de B. En producción va por HTTP/2.
  await B.tv.close();
  const panel = await A.context.newPage();
  await panel.goto(A.base + '/admin/');
  await panel.waitForFunction(async base => (await (await fetch(base + '/api/admin/status')).json()).spotify.connected, A.base);
  const oldAccess = await panel.evaluate(() => JSON.parse(localStorage.getItem('fiesta.spotify')).accessToken);
  assert.ok((await panel.request.post(A.base + '/api/_mock/expire', { data: {} })).ok());
  await input.fill(item.name);
  await landing.getByRole('option').first().waitFor();
  const refreshed = await panel.evaluate(() => JSON.parse(localStorage.getItem('fiesta.spotify')).accessToken);
  assert.notEqual(refreshed, oldAccess);
  secrets.add(refreshed);
  await panel.goto(B.base + '/admin/');
  await panel.locator('input[type=password]').waitFor();
  await panel.goto(B.base + '/pantalla/');
  await panel.getByRole('link', { name: 'Go to host panel' }).waitFor();
  for (const record of await Promise.all(traffic)) for (const secret of secrets) {
    assert.ok(secret && !record.includes(secret), 'Host request contained Spotify credentials');
  }
} finally {
  await browser?.close();
  await demo.stop();
}

