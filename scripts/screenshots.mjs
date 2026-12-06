// Uso: npm run -s build && node scripts/screenshots.mjs [--lang en|es|all]
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { en, es } from '../web/src/lib/i18n-dict.ts';
import { startDemo } from './demo.mjs';

const { values: { lang } } = parseArgs({ options: { lang: { type: 'string', default: 'all' } } });
const settings = {
  en: { port: 3198, partyName: 'Friday Night', guestNames: ['Maya', 'Leo', 'Sofia', 'Sam', 'Noah'], locale: 'en-US', copy: en, query: 'the', tagline: 'The party jukebox for Spotify', sub: 'Guests scan a QR code and add songs from their phones. No app, no account.' },
  es: { port: 3199, partyName: 'Cumple de Lucía', guestNames: ['Lucía', 'Marc', 'Carla', 'Pau', 'Íñigo'], locale: 'es-ES', copy: es, query: 'luna', tagline: 'El jukebox de tus fiestas con Spotify', sub: 'Tus invitados escanean un QR y ponen canciones desde el móvil. Sin app ni cuenta.' },
};

async function poll(page, condition, message, ms = 6000) {
  const end = Date.now() + ms;
  do {
    if (await condition()) return;
    await page.waitForTimeout(200);
  } while (Date.now() < end);
  throw new Error(message);
}

async function capture(browser, d, { guestNames, locale, copy, query, tagline, sub }) {
  const dir = fileURLToPath(new URL(`../docs/screenshots/${lang}/`, import.meta.url));
  fs.mkdirSync(dir, { recursive: true });
  const files = [];
  const shot = async (page, name, options) => {
    await page.evaluate(() => document.fonts.ready.then(() => true));
    await poll(page, () => page.evaluate(() => [...document.images].every((img) => img.complete && img.naturalWidth > 0)), name);
    // sin avisos flotantes tapando la captura
    await poll(page, async () => (await page.locator('[data-sonner-toast]').count()) === 0, `${name}: avisos`, 15000);
    await page.waitForTimeout(1600);
    const file = path.join(dir, name);
    await page.screenshot({ path: file, animations: 'disabled', ...options });
    files.push(file);
  };
  const mobile = { width: 390, height: 844 };
  const desktop = { width: 1440, height: 900 };
  const pageAt = async (viewport, storageState) => {
    const ctx = await browser.newContext({ viewport, locale, storageState, deviceScaleFactor: viewport === mobile ? 2 : 1, hasTouch: viewport === mobile, colorScheme: 'dark', reducedMotion: 'reduce' });
    ctx.setDefaultTimeout(8000);
    return ctx.newPage();
  };
  const g = await pageAt(mobile);
  await g.addInitScript(() => localStorage.setItem('fiesta.help.seen', '1'));
  await g.goto(`${d.base}/?p=${d.pin}`);
  await g.getByLabel(copy['guest.yourName']).fill(guestNames[0]);
  // El servidor distingue a dos invitados con el mismo nombre por su cookie.
  await g.context().addCookies(d.firstGuestCookies.map((c) => ({ ...c, url: d.base + '/' })));
  await g.getByRole('button', { name: copy['guest.join'], exact: true }).click();
  const partyReady = async (p) => {
    await p.getByRole('heading', { name: d.cat[2].name, exact: true }).waitFor();
    await p.locator('section[aria-labelledby=qh] li').nth(2).waitFor();
  };
  await partyReady(g);
  await shot(g, 'guest-party.png');
  // color de acento de la canción que suena, para la imagen social
  const accent = await g.getByRole('button', { name: copy['guest.addASong'], exact: true }).evaluate((el) => getComputedStyle(el).backgroundColor);
  const wide = await pageAt(desktop, await g.context().storageState());
  await wide.goto(d.base + '/'); await partyReady(wide); await shot(wide, 'guest-desktop.png');
  await wide.context().close();

  await g.getByRole('button', { name: copy['guest.addASong'], exact: true }).click();
  await g.getByPlaceholder(copy['guest.songOrArtist']).fill(query);
  await g.locator('[role=option][aria-disabled=false]').first().waitFor();
  await shot(g, 'guest-search.png');
  await g.getByRole('button', { name: copy['guest.closeSearch'] }).click();

  const host = await pageAt(desktop);
  await host.request.post(`${d.base}/api/admin/login`, { data: { key: d.key }, failOnStatusCode: true });
  await host.goto(d.base + '/admin/'); await host.locator('#sec-queue li').first().waitFor();
  await shot(host, 'host-live.png');
  const adminState = await host.context().storageState();
  const small = await pageAt(mobile, adminState);
  await small.goto(d.base + '/admin/'); await small.getByTestId('pin').waitFor();
  await shot(small, 'host-mobile.png'); await small.context().close();

  const tv = await pageAt({ width: 1920, height: 1080 }, adminState);
  await tv.goto(d.base + '/pantalla/'); await tv.getByAltText(copy['tv.qrAlt']).waitFor();
  // un clic quita el aviso «pantalla completa» (en headless no entra en pantalla completa)
  await tv.mouse.click(5, 5); await tv.getByText(copy['tv.clickForFullScreen']).waitFor({ state: 'hidden' });
  await shot(tv, 'tv.jpg', { quality: 85 });
  const background = await tv.locator('html').evaluate((el) => getComputedStyle(el).backgroundColor);
  const frame = await tv.locator('body').evaluate((el) => getComputedStyle(el).color);
  await tv.context().close();

  const pin = host.getByRole('button', { name: copy['admin.pinNamedSong'].replace('{name}', d.cat[5].name), exact: true });
  await pin.click(); await pin.waitFor({ state: 'hidden' });
  const now = g.getByRole('region', { name: copy['common.nowPlaying'] }).getByRole('heading');
  const own = g.getByText(copy['guest.yourSongIsOn'], { exact: true });
  for (let i = 0; i < 4 && !(await own.isVisible()); i++) {
    const previous = await now.innerText();
    await d.admin('POST', 'admin/control/skip');
    await poll(g, async () => previous !== await now.innerText(), 'No ha cambiado la canción');
  }
  await own.waitFor(); await shot(g, 'guest-your-song.png');
  // que la suya acabe de sonar, para que la despedida la cuente como sonada
  const mine = await now.innerText();
  await d.admin('POST', 'admin/control/skip');
  await poll(g, async () => mine !== await now.innerText(), 'No ha cambiado la canción');
  const end = { name: copy['admin.endParty'], exact: true };
  await host.getByRole('button', end).click(); await host.getByRole('alertdialog').getByRole('button', end).click();
  await g.getByRole('heading', { name: copy['guest.yourNight'], exact: true }).waitFor();
  await shot(g, 'farewell.png');

  const hero = await pageAt({ width: 1600, height: 900 });
  const data = (name, type) => `data:image/${type};base64,${fs.readFileSync(path.join(dir, name)).toString('base64')}`;
  await hero.setContent(`<style>body{margin:0;background:${background}}img{position:absolute;box-sizing:border-box}.tv{top:120px;left:40px;width:1200px;border-radius:16px;box-shadow:0 24px 80px rgb(0 0 0/.5)}.phone{top:72px;right:40px;width:348px;border:9px solid ${frame};border-radius:44px;box-shadow:0 24px 80px rgb(0 0 0/.6)}</style>
    <img class="tv" src="${data('tv.jpg', 'jpeg')}"><img class="phone" src="${data('guest-party.png', 'png')}">`);
  await shot(hero, 'hero.png');

  // imagen para compartir el repositorio (Settings → Social preview), 1280×640
  const font = fs.readFileSync(fileURLToPath(import.meta.resolve('@fontsource-variable/bricolage-grotesque/files/bricolage-grotesque-latin-standard-normal.woff2'))).toString('base64');
  const social = await pageAt({ width: 1280, height: 640 });
  await social.setContent(`<style>@font-face{font-family:B;src:url(data:font/woff2;base64,${font}) format('woff2');font-weight:200 800;font-stretch:75% 100%}
    body{margin:0;height:640px;overflow:hidden;background:${background};color:${frame};font-family:B,sans-serif}
    .t{position:absolute;left:80px;top:150px;width:700px}
    h1{margin:0;font-size:168px;font-weight:800;font-stretch:75%;line-height:.9;letter-spacing:-.01em}h1 span{color:${accent}}
    p{margin:28px 0 0;font-size:44px;font-weight:700;font-stretch:75%;line-height:1.05}small{display:block;margin-top:22px;font-size:26px;line-height:1.35;opacity:.75;max-width:600px}
    img{position:absolute;right:96px;top:56px;width:300px;border:9px solid ${frame};border-radius:44px;transform:rotate(4deg);box-shadow:0 24px 80px rgb(0 0 0/.6)}</style>
    <div class="t"><h1>fiesta<span>.</span></h1><p>${tagline}</p><small>${sub}</small></div><img src="${data('guest-party.png', 'png')}">`);
  await social.evaluate(() => document.fonts.ready.then(() => true));
  await shot(social, 'social.png');
  for (const file of files) console.log(`${path.relative(process.cwd(), file)} (${fs.statSync(file).size} B)`);
}

if (lang === 'all') {
  // config.js fija el puerto y el directorio de datos al importarse.
  for (const language of Object.keys(settings)) execFileSync(process.execPath, [fileURLToPath(import.meta.url), '--lang', language], { stdio: 'inherit' });
} else {
  if (!Object.hasOwn(settings, lang)) throw new Error('--lang en|es|all');
  const { port, partyName, guestNames } = settings[lang];
  const d = await startDemo({ port, partyName, guestNames, catalog: lang });
  try {
    const browser = await chromium.launch();
    try { await capture(browser, d, settings[lang]); } finally { await browser.close(); }
  } finally { await d.stop(); }
}
