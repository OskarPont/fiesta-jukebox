import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium, webkit } from 'playwright';
import { AxeBuilder } from '@axe-core/playwright';
import { startPublicDemo } from '../scripts/demo.mjs';

const shots = new URL('./shots-publica/', import.meta.url);
await fs.mkdir(shots, { recursive: true });
const demo = await startPublicDemo({ port: process.env.PW === 'webkit' ? 3199 : 3198 });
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
    const { code, hostKey } = await (await created).json();
    await panel.getByText('Your party code').waitFor();
    // la clave solo se enseña aquí: tiene que verse entera y poder copiarse
    assert.equal(await panel.locator('code').textContent(), hostKey);
    if (browser.browserType().name() === 'chromium') {
      await panel.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(demo.base).origin });
      await panel.getByRole('button', { name: 'Copy key' }).click();
      await panel.getByRole('button', { name: 'Copied' }).waitFor();
      assert.equal(await panel.evaluate(() => navigator.clipboard.readText()), hostKey);
    }
    if (name === 'Alpha') await panel.screenshot({ path: fileURLToPath(new URL('home-created.png', shots)) });
    await panel.getByRole('link', { name: 'Go to my party' }).click();
    const connect = panel.getByRole('button', { name: 'Connect Spotify', exact: true });
    const next = panel.getByRole('button', { name: 'Done, next' });
    const first = name === 'Alpha';
    const chromiumClipboard = browser.browserType().name() === 'chromium';
    if (first && chromiumClipboard) await panel.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(demo.base).origin });
    const checkStep = async (step, title) => {
      const heading = panel.getByRole('heading', { name: title, exact: true });
      await heading.waitFor();
      if (!first) return;
      // la barra de pasos usa nombres cortos; el título del paso, el largo
      assert.equal(await panel.locator('[aria-current=step]').textContent(), String(step) + ' ' + ['Premium', 'Create the app', 'Client ID', 'Connect'][step - 1]);
      if (step > 1) assert.ok(await heading.evaluate(el => el === document.activeElement));
      for (const width of [320, 390, 1440]) {
        await panel.setViewportSize({ width, height: 900 });
        await panel.evaluate(() => document.fonts.ready);
        assert.ok(await panel.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        if (width === 320) continue;
        assert.deepEqual((await new AxeBuilder({ page: panel }).analyze()).violations.map(v => [v.id,v.nodes.map(n => [n.target,n.failureSummary])]), []);
        await panel.screenshot({ fullPage: true, path: fileURLToPath(new URL('wizard-' + step + '-' + width + '.png', shots)) });
      }
    };
    // quien acaba de llegar (sin Spotify ni fiestas) solo ve la puesta en marcha
    const chrome = async () => ({
      sections: await panel.getByRole('navigation', { name: 'Sections' }).count(),
      palette: await panel.getByRole('button', { name: /^Find an action/ }).count(),
      tv: await panel.getByRole('link', { name: 'Open TV display' }).count(),
      noParty: await panel.getByText('No active party', { exact: true }).count(),
    });
    await panel.setViewportSize({ width: 1440, height: 900 });
    await panel.getByRole('heading', { name: 'Before you start', exact: true }).waitFor();
    assert.deepEqual(await chrome(), { sections: 0, palette: 0, tv: 0, noParty: 0 }, 'pantalla de recién llegado con opciones de más');
    await panel.keyboard.press('Control+k');
    assert.equal(await panel.getByPlaceholder('What would you like to do?').count(), 0, 'Ctrl+K abre acciones sin poder hacer nada');
    await checkStep(1, 'Before you start');
    await next.click();
    await checkStep(2, 'Create the app');
    if (first) {
      for (const [field, value] of [['App name', 'fiesta'], ['App description', 'Jukebox for my parties'], ['Redirect URIs', demo.base + '/conectar/']]) {
        const copy = panel.getByRole('button', { name: 'Copy ' + field, exact: true });
        await copy.locator('..').getByText(value, { exact: true }).waitFor();
        if (chromiumClipboard) {
          await copy.click();
          await panel.waitForFunction(async expected => await navigator.clipboard.readText() === expected, value);
        }
      }
    }
    await next.click();
    // Sonner fades copy notifications out. Run axe on the settled screen.
    await panel.locator('[data-sonner-toast]').first().waitFor({state:'detached'});
    await checkStep(3, 'Copy your Client ID');
    const input = panel.getByLabel('Client ID', { exact: true });
    if (first) {
      await input.fill('wrong');
      await panel.getByRole('alert').filter({ hasText: '32 characters' }).waitFor();
      assert.ok(await next.isDisabled());
      assert.equal(await connect.count(), 0);
    }
    const clientId = first ? 'mock' : 'A19e'.repeat(8);
    if (!first) secrets.add(clientId);
    await input.fill(clientId);
    await next.click();
    await checkStep(4, 'Connect your account');
    if (first) {
      await panel.route('**/conectar/?code=*', route => route.fulfill({ contentType: 'text/html', body: '' }), { times: 1 });
      await connect.click();
      await panel.waitForURL('**/conectar/?code=*');
      const state = await panel.evaluate(() => JSON.parse(sessionStorage.getItem('fiesta.spotify.pkce')).state);
      await panel.goto(demo.base + '/conectar/?error=access_denied&state=' + state);
      const cancelled = panel.getByRole('alert').filter({ hasText: 'You cancelled Spotify authorisation' });
      await cancelled.waitFor();
      await panel.getByRole('link', { name: 'Back to the assistant' }).click();
      await cancelled.waitFor();
      await panel.getByRole('heading', { name: 'Connect your account' }).waitFor();
    }
    const callback = panel.waitForRequest(req => new URL(req.url()).pathname.endsWith('/conectar/'));
    await connect.click();
    await callback;
    await panel.waitForFunction(() => location.pathname.endsWith('/admin/') && localStorage.getItem('fiesta.spotify:' + new URL('../',location.href).pathname));
    const tokens = await panel.evaluate(() => JSON.parse(localStorage.getItem('fiesta.spotify:' + new URL('../',location.href).pathname)));
    secrets.add(tokens.accessToken); secrets.add(tokens.refreshToken);
    // con Spotify y sin fiestas: Inicio y Nueva fiesta; sin «Fiestas anteriores» vacías ni la tele
    await panel.setViewportSize({ width: 1440, height: 900 });
    const sections = panel.getByRole('navigation', { name: 'Sections' }).first();
    await sections.getByRole('button', { name: 'New party', exact: true }).waitFor();
    // Spotify ya no dice si la cuenta es Premium: sin ese dato no se avisa de nada (#119)
    await panel.getByText('Spotify connected', { exact: true }).waitFor();
    assert.equal(await panel.getByText(/Premium/).count(), 0, 'aviso de Premium sin motivo');
    // al recargar con Spotify vinculado, el asistente no asoma mientras se abre el canal
    await panel.addInitScript(() => new MutationObserver(() => { if (document.querySelector('[aria-current=step]')) sessionStorage.setItem('wizardFlash', '1'); }).observe(document, { childList: true, subtree: true }));
    await panel.reload();
    await panel.getByText('Spotify connected', { exact: true }).waitFor();
    assert.equal(await panel.evaluate(() => sessionStorage.getItem('wizardFlash')), null, 'el asistente asoma al recargar');
    // al cambiar de sección la página empieza arriba, con el menú a la vista
    await panel.setViewportSize({ width: 1440, height: 420 });
    await panel.getByRole('button', { name: 'Profile', exact: true }).click();
    await panel.getByRole('button', { name: 'Change Spotify app' }).waitFor();
    await panel.waitForFunction(() => document.activeElement?.id === 'main');
    assert.equal(await panel.evaluate(() => scrollY), 0, 'el menú queda escondido al cambiar de sección');
    // el dibujo del formulario cabe en su recuadro aunque la dirección sea larga
    await panel.getByRole('button', { name: 'Change Spotify app' }).click();
    await panel.getByRole('button', { name: 'Back', exact: true }).click();
    await panel.getByText(/Already have a Spotify app\?/).waitFor();
    const drawing = panel.locator('main [aria-hidden=true][lang=en]');
    assert.ok(await drawing.evaluate(el => { const value = el.children[2].querySelector('div'); value.textContent = 'https://a-rather-long-subdomain.example.org/fiesta/conectar/';
      return [...el.children].every(child => child.getBoundingClientRect().right <= el.getBoundingClientRect().right); }), 'el dibujo se sale de su recuadro');
    await panel.setViewportSize({ width: 1440, height: 900 });
    assert.equal(await sections.getByRole('button', { name: 'Past parties', exact: true }).count(), 0);
    assert.equal(await panel.getByRole('link', { name: 'Open TV display' }).count(), 0);
    await panel.getByRole('button', { name: 'New party', exact: true }).last().click();
    await panel.getByLabel('Party name').fill(name);
    const started = panel.waitForResponse(r => r.url().endsWith('/api/admin/party/start'));
    await panel.getByRole('button', { name: 'Start party', exact: true }).click();
    const { party } = await (await started).json();
    await panel.getByRole('link', { name: 'Open TV display' }).waitFor({ timeout: 5000 });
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
  const create = landing.getByRole('button', { name: 'Create a party' });
  // un fallo al crear la fiesta se explica junto al botón
  await landing.route('**/api/parties', route => route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"full","message":"Party capacity reached."}' }));
  await create.click();
  await landing.getByRole('alert').filter({ hasText: 'Party capacity reached.' }).waitFor();
  await landing.unroute('**/api/parties');
  // sin cuentas no hay dónde iniciar sesión
  assert.equal(await landing.getByRole('link', { name: 'Sign in' }).count(), 0);
  const look = async (name, ready) => {
    for (const width of [320, 1440]) {
      await landing.setViewportSize({ width, height: 900 });
      await ready.waitFor();
      await landing.evaluate(() => document.fonts.ready);
      assert.deepEqual((await new AxeBuilder({ page: landing }).analyze()).violations.map(v => [v.id,v.nodes.map(n => [n.target,n.failureSummary])]), []);
      assert.ok(await landing.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await landing.screenshot({ path: fileURLToPath(new URL(name + '-' + width + '.png', shots)) });
    }
  };
  await look('home', create);
  await landing.getByRole('main').getByRole('link', { name: 'Join a party' }).click();
  await landing.waitForURL(demo.base + '/unirse/');
  await look('join', landing.getByLabel('Party code'));
  await landing.getByLabel('Party code').fill('000000');
  await landing.getByRole('button', { name: 'Join a party' }).click();
  await landing.getByRole('alert').filter({ hasText: 'This party does not exist.' }).waitFor();
  // sin cuentas ni ajustes de contacto, la página de privacidad no habla de correos ni promete plazos
  await landing.goto(demo.base + '/privacidad/');
  await look('privacy', landing.getByText('This server works without accounts.', { exact: false }));
  assert.equal(await landing.getByText('fiesta_admin').count(), 1);
  assert.equal(await landing.getByText(/fiesta_session|delivers our emails|within \d+ days/).count(), 0);
  await landing.getByText('Ask whoever runs the server', { exact: false }).waitFor();
  await landing.goto(demo.base + '/unirse/');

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
  // la canción sigue sonando en Spotify: no se dice que la música está parada (#119)
  await landing.getByText('The host has closed fiesta. The queue carries on as soon as they open it again.').waitFor();
  assert.equal(await landing.getByText('The music has stopped', { exact: false }).count(), 0);
  // Con HTTP/1 (solo en local) WebKit admite 6 conexiones por servidor y cada página del anfitrión abre dos SSE
  // (estado y relé): se libera la TV de B. En producción va por HTTP/2.
  await B.tv.close();
  const panel = await A.context.newPage();
  await panel.goto(A.base + '/admin/');
  await panel.waitForFunction(async base => (await (await fetch(base + '/api/admin/status')).json()).spotify.connected, A.base);
  const oldAccess = await panel.evaluate(() => JSON.parse(localStorage.getItem('fiesta.spotify:' + new URL('../',location.href).pathname)).accessToken);
  assert.ok((await panel.request.post(A.base + '/api/_mock/expire', { data: {} })).ok());
  await input.fill(item.name);
  await landing.getByRole('option').first().waitFor();
  const refreshed = await panel.evaluate(() => JSON.parse(localStorage.getItem('fiesta.spotify:' + new URL('../',location.href).pathname)).accessToken);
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

