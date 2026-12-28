import { chromium, webkit } from 'playwright';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { config } from '../src/config.js';
import { createPublicApp } from '../src/public.js';
import { AxeBuilder } from '@axe-core/playwright';
import { marks, travel } from './marks.mjs';

await fs.mkdir(new URL('./shots/', import.meta.url), { recursive: true });
const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'fiesta-browser-'));
// un puerto por navegador, para poder probar los dos a la vez
const port = process.env.PW === 'webkit' ? 3289 : 3288;
const origin = 'http://127.0.0.1:' + port;
const base = origin + '/fiesta';
const mail = [];
const { app, close, tenants, expire } = await createPublicApp(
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
    ADMIN_KEY: 'local-server-key',
    PRIVACY_CONTACT: 'privacy@example.org',
    PRIVACY_RETENTION_DAYS: 90,
  },
  // los proveedores solo se enseñan: su intercambio se prueba en test/unit/accounts.test.mjs
  { mail: (m) => mail.push(m), providers: { google: {}, apple: {} } },
);
await app.listen({ host: '127.0.0.1', port });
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
  async function check(target = page) {
    // medir el contraste con los colores finales, no a mitad de una transición
    await target.evaluate(async () => {
      await document.fonts.ready;
      const running = () => document.getAnimations().filter((animation) => animation.playState === 'running');
      do {
        await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
        await Promise.allSettled(running().map((animation) => animation.finished));
      } while (running().length);
    });
    assert.deepEqual(await marks(target), []);
    const report = await new AxeBuilder({ page: target }).analyze();
    assert.deepEqual(
      report.violations.map((v) => v.id),
      [],
    );
    // nada se sale: ni la página, ni las tarjetas de su margen de 16 px, ni los controles de su tarjeta
    const out = await target.evaluate(() => {
      const cards = [...document.querySelectorAll('main > div, main > section')];
      const limit = (el) => el.getBoundingClientRect().right - parseFloat(getComputedStyle(el).paddingRight);
      return [
        document.documentElement.scrollWidth > innerWidth && 'página',
        ...cards.filter((card) => card.getBoundingClientRect().right > innerWidth - 15.5).map(() => 'tarjeta'),
        ...cards.flatMap((card) => [...card.querySelectorAll('button, a, input')].filter((el) => el.getBoundingClientRect().right > limit(card) + 0.5).map((el) => el.textContent || el.id)),
      ].filter(Boolean);
    });
    assert.deepEqual(out, [], 'contenido fuera de su sitio: ' + out.join(', '));
  }
  // la portada es de los dos: entrar en una fiesta u organizar una, las dos cosas a la vista
  const fits = (target) => target.evaluate((el) => el.scrollWidth <= el.clientWidth);
  const tall = (target) => target.evaluate((el) => el.getBoundingClientRect().height >= 44);
  await page.goto(base + '/');
  await page.waitForURL(base + '/inicio/');
  const enter = page.getByRole('main').getByRole('link', { name: 'Entrar en una fiesta' });
  const create = page.getByRole('main').getByRole('link', { name: 'Crear una fiesta' });
  const signIn = page.getByRole('banner').getByRole('link', { name: 'Iniciar sesión' });
  await create.waitFor();
  assert.equal(await page.getByLabel('Código de fiesta').count(), 0, 'el código va en su propia página');
  // los pasos, en el orden en que los da el anfitrión: sin Spotify el panel no deja crear una fiesta
  const steps = () => page.getByRole('region', { name: 'Cómo funciona' }).locator('li b').allTextContents();
  assert.deepEqual(await steps(), ['Conecta tu Spotify Premium', 'Crea una fiesta', 'Invita a tus amigos']);
  for (const [width, height] of [[320, 640], [390, 844], [768, 1024], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    await check();
    for (const target of [enter, create, signIn]) {
      assert.ok(await tall(target), 'control demasiado pequeño');
      const box = await target.boundingBox();
      assert.ok(box.y + box.height <= height, `hay que desplazarse para elegir a ${width} px`);
    }
    await page.screenshot({ path: `test/shots/home-${width}.png`, fullPage: true });
  }
  // sin música, el tono gira en proporción a lo que se mueve el ratón
  const hue = () => page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => ok(Number(document.documentElement.style.getPropertyValue('--h')))))));
  for (const [px, degrees] of [[100, 5], [1000, 50]]) {
    await page.mouse.move(10, 300);
    const from = await hue();
    await page.mouse.move(10 + px, 300, { steps: 10 });
    const turned = await hue() - from;
    assert.ok(Math.abs(turned - degrees) < 0.3, `${px} px giran ${turned} grados`);
  }
  // al pasar por un botón mientras gira, su color cambia al momento y no se queda atrás
  const button = page.getByRole('banner').getByRole('link', { name: 'Iniciar sesión' });
  const box = await button.boundingBox();
  await page.mouse.move(box.x - 300, box.y + 10);
  await page.mouse.move(box.x + box.width / 2, box.y + 10, { steps: 10 });
  await hue();
  const lag = await button.evaluate((el) => el.getAnimations().length);
  assert.equal(lag, 0, 'el botón se queda atrás al girar el tono');
  // sigue igual en la página siguiente, y al recargar sale otro al azar
  const before = await hue() % 360;
  await page.goto(base + '/unirse/');
  assert.ok(Math.abs(await hue() - before) < 0.2, 'el tono salta al cambiar de página');
  const random = new Set();
  for (let i = 0; i < 4; i++) { await page.reload(); random.add(await hue()); }
  assert.ok(random.size > 1, 'el tono no es al azar');
  // con cualquier tono se lee todo
  const low = await page.evaluate(() => {
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 1;
    const g = canvas.getContext('2d', { willReadFrequently: true }), root = document.documentElement;
    const probe = document.body.appendChild(document.createElement('i'));
    const luminance = (name) => {
      probe.style.color = `var(--${name})`; g.fillStyle = getComputedStyle(probe).color; g.fillRect(0, 0, 1, 1);
      const [r, gr, b] = [...g.getImageData(0, 0, 1, 1).data].map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * gr + 0.0722 * b;
    };
    const pairs = [['song-ink', 'song', 4.5], ['foreground', 'background', 4.5], ['soft', 'raised', 4.5], ['song-text', 'raised', 4.5], ['danger', 'raised', 4.5], ['warn', 'raised', 4.5], ['ok', 'card', 4.5], ['song', 'card', 3], ['line', 'card', 3]];
    root.style.transition = 'none';
    const out = [];
    for (let h = 0; h < 360; h += 5) {
      root.style.setProperty('--h', h);
      for (const [x, y, need] of pairs) { const [hi, lo] = [luminance(x), luminance(y)].sort((m, n) => n - m); if ((hi + 0.05) / (lo + 0.05) < need) out.push(`${x}/${y} a ${h}`); }
    }
    return out;
  });
  assert.deepEqual(low, [], 'contraste bajo: ' + low.join(', '));
  await page.goto(base + '/inicio/');
  await enter.click();
  await page.waitForURL(base + '/unirse/');
  // la entrada del invitado: solo el código, y un enlace a la portada
  const join = page.getByRole('button', { name: 'Entrar en una fiesta' });
  const host = page.getByRole('link', { name: 'Empieza aquí' });
  for (const [width, height] of [[320, 640], [390, 844], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => document.fonts.ready);
    await check();
    for (const target of [page.getByLabel('Código de fiesta'), join, host]) assert.ok(await tall(target), 'control demasiado pequeño');
    // las letras más anchas también caben enteras en el campo
    for (const wide of ['wwwwww', 'mmmmmm']) {
      await page.getByLabel('Código de fiesta').fill(wide);
      assert.ok(await fits(page.getByLabel('Código de fiesta')), `${wide} se corta a ${width} px`);
    }
    await page.getByLabel('Código de fiesta').fill('');
    const box = await join.boundingBox();
    assert.ok(box.y + box.height <= height, 'hay que desplazarse para entrar');
    await page.screenshot({ path: `test/shots/entry-${width}.png`, fullPage: true });
  }
  await page.getByLabel('Código de fiesta').fill('zzzzzz');
  await join.click();
  await page.getByRole('alert').filter({ hasText: 'Esta fiesta no existe.' }).waitFor();
  // con el código mal, el foco del teclado sigue viéndose sobre el color de la portada
  await page.getByLabel('Código de fiesta').press('End');
  const outline = await page.getByLabel('Código de fiesta').evaluate((el) => { const c = getComputedStyle(el); return [c.outlineStyle, c.outlineWidth, c.outlineColor === getComputedStyle(el.closest('.slab')).color]; });
  assert.deepEqual(outline, ['solid', '3px', true]);
  // la tele enseña la dirección sin la barra final
  await page.goto(base + '/unirse');
  await page.waitForURL(base + '/unirse/');
  await host.click();
  await page.waitForURL(base + '/inicio/');
  // si no se sabe si hay cuentas, se puede entrar igual, y «Crear una fiesta» vuelve a preguntar
  const flaky = await context.newPage();
  await flaky.route('**/api/access', (route) => route.fulfill({ status: 500, body: '{}' }));
  await flaky.goto(base + '/inicio/');
  const retry = flaky.getByRole('button', { name: 'Crear una fiesta' });
  await retry.click();
  await flaky.getByRole('alert').filter({ hasText: 'No se han podido cargar las opciones para organizar una fiesta.' }).waitFor();
  await flaky.getByRole('main').getByRole('link', { name: 'Entrar en una fiesta' }).waitFor();
  await check(flaky);
  await flaky.unroute('**/api/access');
  await retry.click();
  await flaky.waitForURL(base + '/cuenta/');
  // un error del proveedor se enseña una vez, junto al formulario y no en una tarjeta vacía
  await flaky.addInitScript(() => {
    new MutationObserver(() => { if (document.querySelector('main h1') && !document.querySelector('main form')) sessionStorage.setItem('bare', '1'); }).observe(document, { childList: true, subtree: true });
  });
  await flaky.goto(base + '/cuenta/?error=provider');
  await flaky.getByRole('alert').filter({ hasText: 'No se pudo verificar esta identidad.' }).waitFor();
  assert.equal(await flaky.evaluate(() => sessionStorage.getItem('bare')), null);
  await flaky.close();
  // los dos idiomas caben a 320 px en cada modo de la pantalla de cuenta
  for (const [locale, modes] of [['es-ES', ['Iniciar sesión', 'Crear cuenta', '¿Has olvidado tu contraseña?']], ['en-US', ['Sign in', 'Create account', 'Forgot your password?']]]) {
    const narrow = await (await browser.newContext({ locale, viewport: { width: 320, height: 640 } })).newPage();
    await narrow.goto(base + '/inicio/');
    await narrow.getByRole('banner').getByRole('link', { name: modes[0] }).waitFor();
    await check(narrow);
    await narrow.goto(base + '/unirse/');
    await narrow.getByRole('main').getByRole('button').waitFor();
    await check(narrow);
    await narrow.goto(base + '/inicio/');
    await narrow.getByRole('contentinfo').getByRole('link', { name: locale === 'es-ES' ? 'Privacidad' : 'Privacy' }).click();
    await narrow.waitForURL(base + '/privacidad/');
    await narrow.getByRole('link', { name: 'privacy@example.org' }).waitFor();
    const spanish = locale === 'es-ES';
    for (const limit of spanish ? ['en un máximo de 90 días', 'A los 90 días de acabar la fiesta', '12 horas sin actividad', 'durante 180 días', 'sí la apunta']
      : ['deleted within 90 days', '90 days after the party ends', '12 hours without activity', 'for 180 days', 'does record it']) assert.equal(await narrow.getByText(limit).count(), 1, limit);
    assert.equal(await narrow.getByText('fiesta_session').count(), 1);
    await check(narrow);
    // con un proxy que no apunta las visitas normales, la página lo dice y mantiene el plazo de esos registros
    await narrow.route('**/api/privacy', async (route) => { const response = await route.fetch(); await route.fulfill({ response, json: { ...await response.json(), visitLogs: false } }); });
    await narrow.reload();
    await narrow.getByText(spanish ? 'solo la apunta, junto con la página y el navegador, si entras con http://' : 'only if you use http:// instead of https://').waitFor();
    assert.equal(await narrow.getByText(spanish ? 'en un máximo de 90 días' : 'deleted within 90 days').count(), 1);
    assert.equal(await narrow.getByText(spanish ? 'sí la apunta' : 'does record it').count(), 0);
    await check(narrow);
    await narrow.unroute('**/api/privacy');
    await narrow.goto(base + '/cuenta/?new=1');
    for (const name of [modes[1], modes[0], modes[2]]) {
      await narrow.getByRole('button', { name, exact: true }).first().click();
      await check(narrow);
    }
    await narrow.context().close();
  }
  await create.click();
  await page.waitForURL(base + '/cuenta/');
  // la misma pantalla sirve para crear cuenta (abierta desde la portada) y para iniciar sesión
  const tab = (name) => page.getByRole('button', { name, exact: true, pressed: true });
  await tab('Crear cuenta').waitFor();
  // mientras el ratón gira el color de fondo, la marca también viaja en vez de saltar
  await page.evaluate(() => { document.documentElement.dataset.turning = ''; });
  assert.ok((await travel(page.getByRole('button', { name: 'Iniciar sesión', exact: true }))).steps >= 3, 'la marca salta');
  await page.evaluate(() => { delete document.documentElement.dataset.turning; });
  await click('Crear cuenta');
  await tab('Crear cuenta').waitFor();
  await click('Iniciar sesión');
  await tab('Iniciar sesión').waitFor();
  assert.equal(await page.locator('input[type=password]').count(), 1);
  for (const provider of ['google', 'apple']) assert.equal(await page.getByRole('link', { name: new RegExp('^Continuar con ' + provider, 'i') }).getAttribute('href'), '/fiesta/cuenta/' + provider);
  for (const [width, height] of [[1440, 900], [320, 780]]) {
    await page.setViewportSize({ width, height });
    await check();
    assert.deepEqual(await steps(), ['Conecta tu Spotify Premium', 'Crea una fiesta', 'Invita a tus amigos']);
    await page.screenshot({ path: `test/shots/account-${width}.png`, fullPage: true });
  }
  await page.goto(base + '/cuenta/');
  await tab('Iniciar sesión').waitFor();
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
  assert.equal(await page.locator('#sec-spotify, main').getByRole('link', { name: 'Privacidad' }).first().evaluate((a) => a.href), base + '/privacidad/');
  const returned = page.waitForResponse(r => r.url() === base + '/panel/' && r.request().isNavigationRequest());
  await click('Conectar Spotify');
  assert.ok((await returned).ok());
  await page.waitForURL('**/panel/');
  await page.getByRole('button', { name: 'Perfil', exact: true }).first().waitFor();
  await page.waitForFunction(async () => {
    const root = document.querySelector('meta[name=fiesta-base]').content;
    return (await (await fetch(root + 'api/admin/status')).json()).spotify.connected;
  }, null, { timeout: 15000 });
  // con la sesión abierta, la pantalla de cuenta lleva al panel sin enseñar el perfil ni el formulario por el camino
  await page.addInitScript(() => {
    new MutationObserver(() => { if (location.pathname.endsWith('/cuenta/') && document.querySelector('main h1')) sessionStorage.setItem('accountSeen', '1'); }).observe(document, { childList: true, subtree: true });
  });
  await page.goto(base + '/cuenta/');
  await page.waitForURL('**/panel/');
  assert.equal(await page.evaluate(() => sessionStorage.getItem('accountSeen')), null);
  // si el panel no abre, se enseña la cuenta con el error y se puede volver a intentar
  await page.route('**/fiesta/api/parties', (route) => route.fulfill({ status: 503, contentType: 'application/json', body: '{}' }));
  await page.goto(base + '/cuenta/');
  await page.getByRole('alert').filter({ hasText: 'No se pudo completar este paso.' }).waitFor();
  await page.getByText(email).waitFor();
  await page.unroute('**/fiesta/api/parties');
  await click('Ir al panel');
  await page.waitForURL('**/panel/');
  // desde el panel se vuelve a la portada, que ya sabe que hay sesión y lleva de vuelta
  await page.getByRole('link', { name: 'Volver a fiesta' }).click();
  await page.waitForURL(base + '/inicio/');
  await page.getByRole('banner').getByRole('link', { name: 'Mi panel' }).waitFor();
  await check();
  assert.equal(await create.count(), 0);
  await page.getByRole('link', { name: 'Ir a mi panel' }).click();
  await page.waitForURL('**/panel/');
  await page.goto(base + '/cuenta/?profile=1');
  await page.getByText(email).waitFor();
  await check();
  const other = await browser.newContext({ locale: 'es-ES' });
  const second = await other.newPage();
  await second.goto(base + '/cuenta/');
  await second.locator('input[type=email]').fill(email);
  await second.locator('input[type=password]').fill(password);
  await second.getByRole('button', { name: 'Entrar', exact: true }).click();
  await second.getByRole('button', { name: 'Perfil', exact: true }).first().waitFor();
  const workspace = await second.evaluate(() => new URL(document.querySelector('meta[name=fiesta-base]').content, location.href).href);
  const post = (route, data) => other.request.post(workspace + 'api/' + route, { data, headers: { origin } });
  const { party } = await (await post('admin/party/start', { name: 'Noche de verano' })).json();
  const invite = base + '/p/' + party.code;
  assert.ok((await other.request.post(invite + '/api/join', { data: { name: 'Alex' }, headers: { origin } })).ok());
  const guest = await browser.newPage({ locale: 'es-ES' });
  await guest.goto(base + '/unirse/');
  await guest.getByLabel('Código de fiesta').fill(party.code.toUpperCase());
  await guest.getByRole('button', { name: 'Entrar en una fiesta' }).click();
  await guest.waitForURL(invite + '/');
  await guest.getByLabel('Tu nombre').fill('Pat');
  assert.equal(await guest.getByRole('link', { name: 'Privacidad' }).evaluate((a) => a.href), base + '/privacidad/');
  assert.equal(await guest.getByLabel('PIN de la fiesta').count(), 0);
  await guest.getByRole('button', { name: 'Entrar', exact: true }).click();
  await guest.getByRole('button', { name: 'Entendido' }).click();
  const tv = await other.newPage();
  await tv.goto(workspace + 'pantalla/');
  await tv.getByText('Noche de verano').first().waitFor();
  await tv.getByText(party.code, { exact: true }).waitFor();
  await tv.getByText(`127.0.0.1:${port}/fiesta/unirse`, { exact: true }).waitFor();
  // la tele de verdad: su navegador va directo a su página, y se une con el código que enseña
  const room = await browser.newContext({ locale: 'es-ES', viewport: { width: 1280, height: 720 }, userAgent: 'Mozilla/5.0 (Linux; NetCast; U) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/79.0.3945.79 Safari/537.36 SmartTV/10.0 Colt/2.0' });
  const tele = await room.newPage();
  tele.on('pageerror', (e) => errors.push('tele: ' + e.message));
  async function checkTele(name) {
    await tele.evaluate(() => document.fonts.ready);
    await tele.waitForTimeout(1500); // el color final
    assert.deepEqual((await new AxeBuilder({ page: tele }).analyze()).violations.map((v) => v.id), [], name);
    assert.deepEqual(await tele.evaluate(() => [...document.querySelectorAll('#screen *')].filter((el) => { const r = el.getBoundingClientRect(); return r.width > 1 && (r.right > innerWidth + 1 || r.bottom > innerHeight + 1); }).map((el) => el.className)), [], name + ': algo se sale');
    await tele.screenshot({ path: `test/shots/${engine.name()}-tele-${name}.png` });
  }
  const teleCode = async () => { await tele.locator('.code').waitFor({ timeout: 12000 }); return (await tele.locator('.code').textContent()).replace(/\D/g, ''); };
  await tele.goto(base);
  await tele.waitForURL(base + '/tv/');
  const digits = await teleCode();
  assert.match(digits, /^\d{6}$/);
  await tele.getByRole('heading', { name: 'Pon fiesta en esta tele' }).waitFor();
  await checkTele('codigo');
  const showOnTv = (target) => target.getByRole('button', { name: 'Ver en la tele' }).click();
  const field = (target) => target.getByLabel('Código que sale en la tele');
  await showOnTv(second);
  await second.getByText(`127.0.0.1:${port}/fiesta/tv`, { exact: true }).waitFor();
  await field(second).fill(digits === '000000' ? '111111' : '000000');
  await second.getByRole('button', { name: 'Vincular tele' }).click();
  await second.getByRole('alert').filter({ hasText: 'Ese código no vale.' }).waitFor();
  await field(second).fill(digits.slice(0, 3) + ' ' + digits.slice(3));
  await field(second).press('Enter');
  await second.getByRole('status').filter({ hasText: 'Tele vinculada.' }).waitFor();
  await tele.getByText('Noche de verano').waitFor({ timeout: 12000 });
  await tele.getByText(party.code, { exact: true }).waitFor();
  await tele.getByText(`127.0.0.1:${port}/fiesta/unirse`, { exact: true }).waitFor();
  assert.ok(await tele.getByAltText('Código QR para entrar a la fiesta').evaluate((img) => img.decode().then(() => img.naturalWidth > 0)));
  // aquí nadie tiene Spotify abierto, y la tele lo dice
  await tele.getByRole('status').filter({ hasText: 'El anfitrión ha cerrado fiesta.' }).waitFor();
  await checkTele('ausente');
  await post('admin/summary/show', { on: true });
  await tele.getByRole('heading', { name: 'DJ de la noche' }).waitFor();
  await checkTele('resumen');
  await post('admin/summary/show', { on: false });
  // al recargar sigue vinculada
  await tele.reload();
  await tele.getByText('Noche de verano').waitFor();
  await page.reload();
  await page.getByRole('listitem').or(page.getByText('Solo ve la pantalla.')).first().waitFor();
  await page.getByRole('button', { name: 'Desvincular' }).waitFor();
  await check();
  await click('Cerrar todas las sesiones');
  await tv.getByText(/Abre esta pantalla desde el panel/).waitFor({ timeout: 12000 });
  assert.notEqual(await teleCode(), digits, 'la tele también se desvincula');
  assert.ok((await other.request.get(invite + '/api/me')).ok());
  await second.waitForURL(base + '/cuenta/', { timeout: 12000 });
  await second.getByText('Crear cuenta').waitFor();
  await other.close();
  await page.getByText('Crear cuenta').waitFor();
  await address();
  await pass(password);
  await click('Entrar');
  await page.waitForURL('**/panel/');
  await page.getByRole('button', { name: 'Perfil', exact: true }).first().waitFor();
  await page.locator('#sec-party').getByText(party.code, { exact: true }).waitFor();
  // con la fiesta en marcha, el panel tiene que seguir abierto para que suene la música
  assert.equal(await page.getByRole('link', { name: 'Volver a fiesta' }).getAttribute('target'), '_blank');
  await page.locator('#sec-party').screenshot({ path: 'test/shots/event-code.png' });
  // desde un móvil estrecho el diálogo cabe, y la tele vuelve
  await showOnTv(page);
  await field(page).waitFor();
  await check();
  await page.screenshot({ path: `test/shots/${engine.name()}-tv-dialog.png` });
  await field(page).fill(await teleCode());
  await page.getByRole('button', { name: 'Vincular tele' }).click();
  await page.getByRole('status').filter({ hasText: 'Tele vinculada.' }).waitFor();
  await tele.getByText('Noche de verano').waitFor({ timeout: 12000 });
  await page.keyboard.press('Escape');
  // con el panel abierto y Spotify conectado, lo que piden los invitados sale en la tele
  const [song] = (await (await guest.request.get(invite + '/api/search?q=playa')).json()).results;
  assert.ok((await guest.request.post(invite + '/api/queue', { data: { uri: song.uri }, headers: { origin } })).ok());
  await tele.getByText(song.name).first().waitFor({ timeout: 12000 });
  await tele.getByText(/Pat/).first().waitFor();
  await tele.waitForFunction(() => !document.getElementById('note').textContent);
  await checkTele('fiesta');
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
  await pending.waitForURL(base + '/unirse/');
  await pending.close();
  assert.ok((await guest.request.get(invite + '/api/me')).ok());
  await guest.reload();
  await guest.getByRole('button', { name: 'Pon una canción' }).first().waitFor({ timeout: 10000 });
  const archived = page.waitForResponse(workspace + 'api/admin/history/' + party.id);
  assert.ok((await context.request.post(workspace + 'api/admin/party/stop', { data: {}, headers: { origin } })).ok());
  assert.ok((await archived).ok());
  // sin fiesta la tele espera, enseña la siguiente ella sola, y se quita desde la cuenta
  await tele.getByRole('heading', { name: 'Esperando a que empiece la fiesta…' }).waitFor();
  assert.equal(await tele.locator('#toast').textContent(), '', 'un aviso de la fiesta anterior se queda en la tele');
  await checkTele('espera');
  const following = await (await context.request.post(workspace + 'api/admin/party/start', { data: { name: 'La siguiente' }, headers: { origin } })).json();
  await tele.getByText(following.party.code, { exact: true }).waitFor();
  assert.ok((await context.request.post(workspace + 'api/admin/party/stop', { data: {}, headers: { origin } })).ok());
  await page.goto(base + '/cuenta/?profile=1');
  await page.getByRole('button', { name: 'Desvincular' }).click();
  await teleCode();
  assert.equal(await page.getByRole('button', { name: 'Desvincular' }).count(), 0);
  await room.close();
  // pasan 90 días: el historial pierde los nombres, no las canciones ni los números
  const space = new URL(workspace).pathname.split('/').at(-2);
  const { ctx } = tenants.get(space);
  const old = ctx.library.getParty(party.id);
  const played = { uri: 'spotify:track:x', artists: ['Banda'], image: null, playedAt: old.endedAt, durationMs: 180000, playLikes: 2, queueLikes: 0, partyId: party.id };
  old.history.push({ ...played, trackId: 'x', name: 'La que pidió Nerea', addedBy: { id: 'g1', name: 'Nerea' } }, { ...played, trackId: 'y', name: 'La del anfitrión', addedBy: null, filler: 'host', playLikes: 0 });
  const reopen = async () => {
    await page.goto(base + '/panel/');
    await page.getByRole('button', { name: 'Fiestas anteriores' }).last().click();
    await page.getByRole('main').getByRole('button', { name: party.name }).click();
  };
  await reopen();
  await page.getByText('Nerea', { exact: true }).first().waitFor();
  old.endedAt -= 91 * 86400000;
  await expire();
  await reopen();
  await page.getByText('Los nombres se borran a los 90 días.').waitFor();
  assert.equal(await page.getByText('Nerea', { exact: true }).count(), 0);
  const row = (name) => page.getByRole('listitem').filter({ hasText: name });
  assert.doesNotMatch(await row('La que pidió Nerea').first().innerText(), /Sin pedir/);
  assert.match(await row('La del anfitrión').first().innerText(), /Sin pedir/);
  await check();
  await page.screenshot({ path: new URL('./shots/' + engine.name() + '-forgotten.png', import.meta.url).pathname.replace(/^\/(\w:)/, '$1').replaceAll('%20', ' ') });
  await guest.getByText('La fiesta ha terminado. ¡Gracias por venir!').first().waitFor();
  const ended = await guest.goto(invite + '/');
  assert.equal(ended.status(), 410);
  await guest.getByText('Esta fiesta ha terminado.').waitFor();
  await guest.getByRole('link', { name: 'Entrar en otra fiesta' }).click();
  await guest.waitForURL(base + '/unirse/');
  await guest.close();
  // quien lleva el servidor ve los totales de la noche (dos fiestas, dos invitados y una canción), y solo con su clave
  const owner = await (await browser.newContext({ locale: 'es-ES', viewport: { width: 320, height: 780 } })).newPage();
  assert.equal((await owner.goto(base + '/estadisticas/')).status(), 401);
  const key = owner.getByLabel('Clave del servidor');
  await key.fill('otra-clave');
  await owner.getByRole('button', { name: 'Ver los números' }).click();
  await owner.getByRole('alert').filter({ hasText: 'Clave incorrecta.' }).waitFor();
  await check(owner);
  await key.fill('local-server-key');
  await owner.getByRole('button', { name: 'Ver los números' }).click();
  for (const [name, total] of [['Fiestas empezadas', 2], ['Invitados que entraron', 2], ['Canciones pedidas', 1]]) await owner.getByRole('region', { name }).getByText(String(total), { exact: true }).first().waitFor();
  await owner.getByText('Números por día').click();
  assert.deepEqual(await owner.locator('tbody td').allTextContents(), ['2', '2', '1']);
  await check(owner);
  assert.equal(new URL(owner.url()).search, '');
  assert.equal((await owner.reload()).status(), 200);
  await owner.setViewportSize({ width: 1440, height: 900 });
  await owner.getByRole('region', { name: 'Fiestas empezadas' }).waitFor();
  await check(owner);
  await owner.context().close();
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
  // sin la carpeta de su espacio, /panel/ y /cuenta/ se mandaban la una a la otra sin fin
  const lost = tenants.get(space);
  tenants.delete(space);
  await lost.app.close();
  await fs.rm(path.join(dir, 'accounts-v1', 'parties', space), { recursive: true });
  const recovered = await context.newPage();
  await recovered.goto(base + '/panel/');
  await recovered.getByRole('button', { name: 'Perfil', exact: true }).first().waitFor();
  assert.equal(recovered.url(), base + '/panel/');
  await recovered.close();
  await page.getByText('Si no entras en 180 días, tu cuenta se borra sola.').waitFor();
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
