// E2E del rediseño: Playwright (flujos y capturas) + axe-core (accesibilidad) contra Spotify simulado.
// Uso: npm run build && npm run e2e
import fs from 'node:fs';
import { chromium, firefox, webkit } from 'playwright';
import { AxeBuilder } from '@axe-core/playwright';
import { startDemo } from '../scripts/demo.mjs';
import { frozen, marks, travel } from './marks.mjs';

const OUT = new URL('./shots/', import.meta.url); fs.mkdirSync(OUT, { recursive: true });
const engine = { chromium, firefox, webkit }[process.env.PW || 'chromium'];
const d = await startDemo({ port: 3197 });
const browser = await engine.launch();
let bad = 0; const errors = [];
let failedVoteUrl, cutting = false;
const check = (ok, name, extra = '') => { if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FALLO'} ${name} ${ok ? '' : extra}`); };
const step = async (name, fn) => { try { await fn(); check(true, name); } catch (e) { check(false, name, e.message.split('\n').slice(0, 4).join(' | ')); } };

async function poll(page, condition, message) {
  const end = Date.now() + 6000;
  do {
    if (await condition()) return;
    await page.waitForTimeout(200);
  } while (Date.now() < end);
  throw new Error(message);
}

async function ctx(kind, admin, locale = 'es-ES') {
  const o = kind === 'mobile' ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true } : kind === 'tv' ? { viewport: { width: 1920, height: 1080 } } : { viewport: { width: 1440, height: 900 } };
  const c = await browser.newContext({ ...o, locale });
  if (admin) await c.request.post(`${d.base}/api/admin/login`, { data: { key: d.key } });
  const p = await c.newPage();
  check(await p.evaluate((locale) => navigator.languages[0] === locale, locale), `idioma del navegador ${locale}`);
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => {
    if (m.type() !== 'error' || /status of 40[139]|status of 429/.test(m.text())) return;
    if (m.location().url === failedVoteUrl && /\b500\b/.test(m.text())) return;
    if (cutting && /ERR_FAILED|NS_ERROR_FAILURE|Load failed|cancelled|ERR_INCOMPLETE_CHUNKED_ENCODING|ERR_CONNECTION/i.test(m.text())) return;
    errors.push(m.text());
  });
  return p;
}
const shot = async (p, n, o = {}) => { await p.waitForTimeout(1600); await p.screenshot({ path: new URL(`${n}.png`, OUT).pathname.replace(/^\/(\w:)/, '$1').replaceAll('%20', ' '), ...o }); };
async function axe(p, name) {
  await p.waitForTimeout(1600); // que acaben las transiciones de color
  // Firefox de Playwright se cae con axe inyectado (sin axe, los flujos pasan): ahí solo se miden desbordes
  const r = process.env.PW === 'firefox' ? { violations: [] } : await new AxeBuilder({ page: p }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    // avisos que entran, salen o quedan ocultos tras otros: su opacidad intermedia da contrastes falsos; los quietos sí se miden
    .exclude('[data-sonner-toast][data-removed="true"]').exclude('[data-sonner-toast][data-visible="false"]').exclude('[data-sonner-toast][data-mounted="false"]').analyze();
  check(!r.violations.length, `axe ${name}`, r.violations.map((v) => `${v.id}(${v.nodes.length}): ${v.nodes[0].html.slice(0, 150)} ${v.nodes[0].any[0]?.message || ''}`).join('\n      '));
  const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  check(over <= 0, `sin desborde horizontal ${name}`, `${over}px`);
  const off = await marks(p);
  check(!off.length, `marca en su sitio ${name}`, off.join(' | '));
}

try {
  // ---------- invitado ----------
  const g = await ctx('mobile');
  await g.goto(`${d.base}/`); await g.getByLabel('PIN de la fiesta').waitFor();
  await axe(g, 'entrada'); await shot(g, '01-entrada');
  await step('PIN incorrecto avisa', async () => { await g.getByLabel('PIN de la fiesta').fill(d.pin === '0000' ? '1111' : '0000'); await g.getByLabel('Tu nombre').fill('Oskar'); await g.getByRole('button', { name: 'Entrar' }).click(); await g.getByText('PIN incorrecto').waitFor({ timeout: 4000 }); });
  await step('entrar con el QR', async () => { await g.goto(`${d.base}/?p=${d.pin}`); await g.getByLabel('Tu nombre').fill('Oskar'); await g.getByRole('button', { name: 'Entrar' }).click(); await g.getByRole('heading', { name: 'Cómo funciona' }).waitFor({ timeout: 5000 }); });
  await axe(g, 'ayuda'); await shot(g, '02-ayuda');
  await g.getByRole('button', { name: 'Entendido' }).click();
  await step('Ahora suena deja tres canciones a la vista en móvil', async () => {
    await poll(g, () => g.evaluate(() => {
      const now = document.querySelector('section[aria-label="Ahora suena"]')?.getBoundingClientRect();
      const dock = document.querySelector('.fixed.bottom-0')?.getBoundingClientRect();
      const rows = [...document.querySelectorAll('section[aria-labelledby=qh] li')].slice(0, 3);
      return scrollY === 0 && now && now.bottom < 420 && dock && rows.length === 3 && rows.every((li) => {
        const r = li.getBoundingClientRect(); return r.height > 0 && r.top >= 0 && r.bottom <= dock.top;
      });
    }), 'Ahora suena llega a 420 px o no caben tres canciones enteras por encima del Dock');
    await axe(g, 'Ahora suena en móvil');
  });
  await step('like a lo que suena', async () => { await g.getByRole('button', { name: /^Me gusta esta canción/ }).click(); await g.getByRole('button', { name: /^Quitar me gusta/ }).waitFor({ timeout: 4000 }); });
  await step('votar una canción', async () => { await g.getByRole('button', { name: /^Votar para que suene antes/ }).first().click(); await g.getByRole('button', { name: /^Quitar mi voto/ }).first().waitFor({ timeout: 4000 }); });
  await step('voto fallido vuelve atrás', async () => {
    const candidate = g.getByRole('button', { name: /^Votar para que suene antes/, pressed: false }).first();
    await candidate.waitFor({ timeout: 4000 }).catch(() => { throw new Error('No hay ninguna canción ajena sin votar'); });
    const name = await candidate.textContent();
    const button = g.getByRole('button', { name, exact: true, pressed: false });
    const path = '**/api/queue/*/vote';
    await g.route(path, (route) => {
      if (route.request().method() !== 'POST') return route.continue();
      failedVoteUrl = route.request().url();
      return route.fulfill({ status: 500, json: { error: 'x', message: 'Fallo de prueba' } });
    });
    try {
      await button.click({ timeout: 4000 }); await g.getByText('Fallo de prueba', { exact: true }).waitFor({ timeout: 4000 });
      await button.waitFor({ timeout: 4000 });
    } finally { await g.unroute(path); failedVoteUrl = undefined; }
  });
  await step('voto de salto', async () => { await g.getByRole('button', { name: /^Saltar 0/ }).click(); await g.getByRole('button', { name: /^Votado 1/ }).waitFor({ timeout: 4000 }); });
  await step('invitado: pausa rellena y saltar en contorno, como en el panel (#77)', async () => {
    const original = (await d.admin('GET', 'admin/status')).settings.pauseMode;
    const variant = (b) => b.getAttribute('data-variant');
    await d.admin('PUT', 'admin/settings', { pauseMode: 'direct' });
    try {
      const pause = g.getByRole('button', { name: /^(Pausa|Seguir)$/ }); await pause.waitFor({ timeout: 5000 });
      if (await variant(pause) !== 'ink') throw new Error('La pausa del invitado no es la acción principal');
      // la canción puede haber cambiado desde el voto anterior: vale cualquiera de los dos estados
      const skip = g.getByRole('button', { name: /^(Saltar|Votado) \d/ });
      // el estilo siempre va con el estado (votado: relleno; sin votar: contorno) y se ven los dos estados
      const seen = new Set();
      for (let i = 0; i < 6 && seen.size < 2; i++) {
        const { voted, v } = await skip.evaluate((el) => ({ voted: /^Votado/.test(el.textContent.trim()), v: el.getAttribute('data-variant') }));
        if (v !== (voted ? 'ink' : 'inkline')) throw new Error(voted ? 'El voto dado no se ve marcado' : 'Saltar compite con la pausa');
        seen.add(voted); if (seen.size < 2) { await skip.click(); await g.waitForTimeout(700); }
      }
      if (seen.size < 2) throw new Error('No se vieron los dos estados de Saltar');
      // sin pausa para invitados, saltar es la única acción y va rellena
      await d.admin('PUT', 'admin/settings', { pauseMode: 'admin' });
      await g.getByRole('button', { name: /^(Pausa|Seguir)$/ }).waitFor({ state: 'detached', timeout: 5000 });
      if (await variant(g.getByRole('button', { name: /^(Saltar|Votado) \d/ })) !== 'ink') throw new Error('Saltar, sola, debe ser la principal');
    } finally { await d.admin('PUT', 'admin/settings', { pauseMode: original }); }
  });
  await axe(g, 'invitado'); await shot(g, '03-invitado'); await shot(g, '04-invitado-entero', { fullPage: true });
  await step('buscar y añadir avisa a cada pantalla en su idioma', async () => {
    const es = await ctx('tv', true); const en = await ctx('tv', true, 'en-US');
    try {
      await Promise.all([es.goto(`${d.base}/pantalla/`), en.goto(`${d.base}/pantalla/`)]);
      await es.getByAltText('Código QR para entrar a la fiesta').waitFor({ timeout: 6000 });
      await en.getByAltText('Scan this QR code to join the party').waitFor({ timeout: 6000 });
      await g.getByRole('button', { name: 'Pon una canción' }).click();
      // búsqueda vacía (#77): una pista y artistas de esta noche para empezar con un toque
      await g.getByRole('status').filter({ hasText: 'Busca por canción o artista.' }).waitFor({ timeout: 4000 });
      const idea = g.getByRole('button', { name: /^Buscar / }).first(); const artist = (await idea.textContent()).trim();
      await idea.click(); await g.getByRole('option').first().waitFor({ timeout: 5000 });
      if (await g.getByPlaceholder('Canción o artista').inputValue() !== artist) throw new Error(`La idea no rellenó la búsqueda con ${artist}`);
      await g.getByPlaceholder('Canción o artista').fill('luna'); await g.getByRole('option').first().waitFor({ timeout: 5000 }); await axe(g, 'búsqueda'); await shot(g, '05-busqueda');
      const [added] = await Promise.all([g.waitForResponse((r) => r.url().endsWith('/api/queue') && r.request().method() === 'POST', { timeout: 5000 }), g.locator('[role=option][aria-disabled=false]').first().click()]);
      const { item } = await added.json();
      await Promise.all([es.getByText(`Oskar añadió ${item.name}`, { exact: true }).waitFor({ timeout: 5000 }), en.getByText(`Oskar added ${item.name}`, { exact: true }).waitFor({ timeout: 5000 })]);
      await g.getByText('Ya en la cola').first().waitFor({ timeout: 5000 });
    } finally { await es.context().close(); await en.context().close(); }
  });
  await step('cerrar búsqueda y ver mi canción', async () => { await g.getByRole('button', { name: 'Cerrar la búsqueda' }).click(); await g.getByText(/^Tu canción · /).waitFor({ timeout: 4000 }); });
  await step('Tu canción indica su puesto en la cola', async () => {
    const rows = g.getByRole('region', { name: 'Lo que viene' }).getByRole('listitem');
    const now = g.getByRole('region', { name: 'Ahora suena' });
    await poll(g, async () => {
      const index = await rows.evaluateAll((items) => items.findIndex((li) => li.querySelector('button[aria-label^="Quitar "]')));
      return index > 0 && await now.getByText(`Tu canción: n.º ${index + 1}`, { exact: true }).isVisible();
    }, 'El puesto de tu canción no coincide con la cola');
  });
  await step('quitar mi canción', async () => {
    const ownRow = g.getByRole('listitem').filter({ has: g.getByText(/^Tu canción · /) });
    const remove = ownRow.getByRole('button', { name: /^Quitar / });
    const song = (await remove.getAttribute('aria-label', { timeout: 4000 })).slice('Quitar '.length);
    const row = g.locator('section[aria-labelledby=qh] li').filter({ hasText: song });
    const dialog = g.getByRole('alertdialog', { name: `¿Quitar «${song}»?` });
    await remove.click(); await dialog.waitFor({ timeout: 4000 }); await axe(g, 'quitar mi canción'); await shot(g, '09-quitar');
    await dialog.getByRole('button', { name: 'Cancelar' }).click(); await dialog.waitFor({ state: 'hidden', timeout: 4000 });
    await row.waitFor({ timeout: 4000 }); await remove.click(); await dialog.getByRole('button', { name: 'Quitar', exact: true }).click();
    await row.waitFor({ state: 'detached', timeout: 4000 });
  });
  await step('cambiar nombre', async () => { await g.getByRole('button', { name: /^Cambiar mi nombre/ }).click(); await g.getByLabel('Nuevo nombre').fill('Oskar P'); await g.getByRole('button', { name: 'Guardar' }).click(); await g.getByRole('button', { name: /Oskar P/ }).waitFor({ timeout: 4000 }); });
  const small = await g.evaluate(() => [...document.querySelectorAll('button, a')].filter((b) => b.offsetParent && b.offsetHeight < 44).map((b) => `${b.getAttribute('aria-label') || b.textContent} ${b.offsetHeight}px`));
  check(!small.length, 'objetivos táctiles de 44 px (invitado)', small.join(', '));
  await step('a 320 px no se rompe', async () => { await g.setViewportSize({ width: 320, height: 640 }); const o = await g.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (o > 0) throw new Error(`desborda ${o}px`); await shot(g, '06-invitado-320'); await g.setViewportSize({ width: 390, height: 844 }); });

  // ---------- panel ----------
  const a = await ctx('desktop');
  await a.goto(`${d.base}/admin/`); await a.getByLabel('Clave de administrador').waitFor(); await axe(a, 'login'); await shot(a, '10-login');
  await step('entrar al panel', async () => { await a.getByLabel('Clave de administrador').fill(d.key); await a.getByRole('button', { name: 'Entrar' }).click(); await a.getByTestId('pin').waitFor({ timeout: 5000 }); if ((await a.getByTestId('pin').textContent()) !== d.pin) throw new Error('PIN distinto'); });
  await axe(a, 'panel'); await shot(a, '11-panel', { fullPage: true });
  await step('nuevo PIN con «expulsar a todos» pide confirmación y se puede cancelar (#78)', async () => {
    const pin = await a.getByTestId('pin').textContent(); const before = (await d.admin('GET', 'admin/status')).activeGuests;
    const box = a.getByRole('checkbox', { name: 'Al cambiar el PIN, expulsar a todos' });
    await box.check(); await a.getByRole('button', { name: 'Nuevo PIN' }).click();
    const dialog = a.getByRole('alertdialog', { name: '¿PIN nuevo y sacar a todos?' }); await dialog.waitFor({ timeout: 4000 });
    await axe(a, 'confirmar nuevo PIN');
    await dialog.getByRole('button', { name: 'Cancelar' }).click(); await dialog.waitFor({ state: 'hidden', timeout: 4000 });
    await a.waitForTimeout(600);
    if ((await a.getByTestId('pin').textContent()) !== pin) throw new Error('Cambió el PIN al cancelar');
    if ((await d.admin('GET', 'admin/status')).activeGuests !== before) throw new Error('Salió gente al cancelar');
    await box.uncheck();
  });
  await step('el panel avisa al perder la conexión y se recupera', async () => {
    const banner = a.getByText('Reconectando…', { exact: true });
    // setOffline no corta un EventSource ya abierto: el servidor cierra las conexiones y el panel no puede reconectar hasta soltar la ruta
    const events = '**/api/events*';
    cutting = true;
    await a.route(events, (r) => r.abort());
    try { d.app.server.closeAllConnections(); await banner.waitFor({ timeout: 10000 }); }
    finally { await a.unroute(events); }
    await banner.waitFor({ state: 'hidden', timeout: 15000 });
    cutting = false;
  });
  await step('paleta Ctrl+K: pausar', async () => { await a.keyboard.press('Control+k'); await a.getByPlaceholder('¿Qué quieres hacer?').waitFor(); await axe(a, 'paleta'); await shot(a, '12-paleta'); await a.keyboard.type('pausar'); await a.keyboard.press('Enter'); await a.getByRole('button', { name: 'Seguir' }).waitFor({ timeout: 6000 }); });
  await step('con una canción manda la carátula: el ratón no cambia el color', async () => {
    const hue = () => a.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => ok(document.documentElement.style.getPropertyValue('--h'))))));
    const from = await hue();
    await a.mouse.move(100, 500); await a.mouse.move(900, 200, { steps: 10 });
    if (await hue() !== from) throw new Error(`${from} -> ${await hue()}`);
  });
  const titles = () => a.locator('#sec-queue ol > li p:first-child').allTextContents();
  await step('poner la siguiente y quitar la chincheta', async () => {
    const tv = await ctx('tv', true);
    try {
      await tv.goto(`${d.base}/pantalla/`);
      // La tercera se puede adelantar y sigue visible en la TV cuando recupera su puesto.
      const tvQueue = tv.getByRole('region', { name: 'A continuación' });
      await poll(tv, async () => await tvQueue.getByRole('listitem').count() >= 3, 'No hay tres canciones en la TV');
      await poll(a, async () => (await titles()).length >= 3, 'No hay tres canciones en el panel');
      const song = (await titles())[2];
      const views = [
        [g, 'invitado', g.locator('section[aria-labelledby=qh] li', { hasText: song }), /^Fijada por el anfitrión · de .+/],
        [a, 'panel', a.locator('#sec-queue ol > li', { hasText: song }), /^Fijada · /],
        [tv, 'TV', tvQueue.getByRole('listitem').filter({ hasText: song }), /^Fijada por el anfitrión/],
      ];
      await a.getByRole('button', { name: `Poner la siguiente: ${song}` }).click();
      await poll(a, async () => (await titles()).slice(0, 2).includes(song), 'La canción no subió');
      for (const [page, name, row, label] of views) {
        await poll(page, async () => await row.locator('.lucide-pin:not(button .lucide-pin)').isVisible() && await row.getByText(label).isVisible(), `Falta la chincheta en ${name}`);
        await axe(page, `chincheta en ${name}`);
      }
      await a.getByRole('button', { name: `Más acciones: ${song}` }).click();
      await a.getByRole('menuitem', { name: 'Quitar chincheta' }).click();
      for (const [page, name, row, label] of views) {
        await poll(page, async () => await row.isVisible() && !await row.locator('.lucide-pin:not(button .lucide-pin)').count() && !await row.getByText(label).count(), `No se quitó la chincheta en ${name}`);
      }
    } finally { await tv.context().close(); }
  });
  await step('atajo espacio: seguir', async () => { await a.evaluate(() => document.activeElement?.blur()); await a.waitForTimeout(400); await a.keyboard.press('Space'); await a.getByRole('button', { name: 'Pausa' }).waitFor({ timeout: 6000 }); });
  await step('panel: «Poner la siguiente» con alfiler y aviso, y sin «↑ 0» en lo que suena (#77)', async () => {
    // icono de alfiler con su aviso al pasar el ratón o al llegar con el teclado
    await a.getByRole('button', { name: /^Poner la siguiente:/ }).first().focus();
    await a.getByRole('tooltip').filter({ hasText: 'Poner la siguiente' }).waitFor({ timeout: 4000 });
    await a.evaluate(() => document.activeElement?.blur());
    const votes = (await d.admin('GET', 'admin/status')).nowPlaying?.queueLikes || 0;
    const shown = await a.getByRole('region', { name: 'Reproducción' }).getByText('votos', { exact: true }).count();
    if (shown !== (votes > 0 ? 1 : 0)) throw new Error(`votos en lo que suena: ${votes}, mostrados: ${shown}`);
  });
  await step('quitar y deshacer', async () => { const n = (await titles()).length; await a.getByRole('button', { name: /^Quitar de la cola/ }).last().click(); await a.getByRole('button', { name: 'Deshacer' }).click({ timeout: 4000 }); await a.waitForTimeout(800); if ((await titles()).length !== n) throw new Error('no se restauró'); });
  await step('vaciar y deshacer', async () => { const n = (await titles()).length; await a.getByRole('button', { name: 'Vaciar' }).click(); await a.getByText('Cola vaciada').waitFor({ timeout: 4000 }); await a.locator('li', { hasText: 'Cola vaciada' }).getByRole('button', { name: 'Deshacer' }).click(); await a.waitForTimeout(800); if ((await titles()).length !== n) throw new Error(`${(await titles()).length} de ${n}`); });
  await step('orden de llegada desde ajustes, con aviso discreto y sin toast (#82)', async () => {
    await a.getByRole('button', { name: 'Ajustes de la fiesta', exact: true }).click(); await a.getByRole('radio', { name: 'Orden de llegada' }).click();
    await a.getByRole('status').filter({ hasText: 'Cambios guardados' }).waitFor({ timeout: 4000 });
    if (await a.locator('[data-sonner-toast]').filter({ hasText: /guardad/i }).count()) throw new Error('Sigue saliendo un toast al guardar ajustes');
  });
  await axe(a, 'ajustes'); await shot(a, '13-ajustes', { fullPage: true });
  await step('flecha en altavoces: solo cambia el foco', async () => {
    await a.getByRole('button', { name: 'Perfil' }).click();
    await a.locator('#main:focus').waitFor({ timeout: 4000 }); // al cambiar de sección el foco pasa al contenido 30 ms después
    const group = a.getByRole('radiogroup', { name: 'Altavoz de la fiesta' });
    const tab = group.locator('[role=radio][tabindex="0"]'); await tab.waitFor({ timeout: 5000 });
    const radios = group.getByRole('radio'); const n = await radios.count();
    const i = await radios.evaluateAll((rs) => rs.findIndex((r) => r.tabIndex === 0));
    const song = async () => (await d.admin('GET', '_mock/state')).mock.current;
    const device = async () => (await d.admin('GET', 'admin/status')).chosenDeviceId;
    const before = await song(); const chosen = await device();
    if (!before || !chosen) throw new Error('Falta la canción o el altavoz de la demo');
    await tab.focus(); await a.keyboard.press('ArrowRight');
    if (!await radios.nth((i + 1) % n).evaluate((r) => r === document.activeElement)) throw new Error('Foco incorrecto');
    const end = Date.now() + 2000;
    do {
      if (await song() !== before || await device() !== chosen) throw new Error('Cambió la canción o el altavoz');
      await a.waitForTimeout(200);
    } while (Date.now() < end);
  });
  await step('deslizador con teclado', async () => { await a.getByRole('button', { name: 'Ajustes de la fiesta' }).click(); const s = a.getByRole('slider', { name: 'Canciones por invitado' }); await s.waitFor(); /* al cambiar de vista el panel lleva el foco a #main a los 30 ms: esperarlo para que no robe el foco al deslizador */ await poll(a, async () => a.evaluate(() => document.activeElement?.id === 'main'), 'El foco no llegó al contenido'); await s.press('ArrowRight'); await poll(a, async () => (await d.admin('GET', 'admin/status')).settings.maxQueuedPerGuest === 9, 'No se guardó el límite'); });
  await a.getByRole('button', { name: 'En directo' }).first().click();
  await step('arrastrar con ratón (dnd kit)', async () => {
    // Se comprueba por nombres y no por puestos: la primera de la cola puede pasar a Spotify durante el paso, perder su asa y mover todos los índices.
    const h = a.locator('[data-grip]'); await h.first().waitFor();
    const name = async (g) => (await g.getAttribute('aria-label')).replace(/^Mover /, '');
    const moved = await name(h.nth(0)); const target = await name(h.nth(2)); const b = await titles();
    // al cambiar de vista el panel lleva el foco a #main a los 30 ms y puede desplazar la página: medir solo cuando el foco ya llegó y la fila está quieta
    await poll(a, async () => a.evaluate(() => document.activeElement?.id === 'main'), 'El foco no llegó al contenido');
    let p = await h.nth(0).boundingBox();
    await poll(a, async () => { await a.waitForTimeout(250); const n = await h.nth(0).boundingBox(); const still = n.y === p.y; p = n; return still; }, 'La cola no deja de moverse');
    const q = await h.nth(2).boundingBox();
    // la fila arrastrada queda justo encima de la de destino: mismo punto de agarre en las dos asas
    await a.mouse.move(p.x + 10, p.y + 20); await a.mouse.down(); await a.mouse.move(p.x + 10, p.y + 40, { steps: 4 }); await a.mouse.move(q.x + 10, q.y + 20, { steps: 14 }); await a.waitForTimeout(400); await a.mouse.up(); await a.waitForTimeout(1200);
    const c = await titles(); if (c.indexOf(moved) !== c.indexOf(target) + 1) throw new Error(`${moved} tras ${target}: ${b.join()} -> ${c.join()}`);
  });
  await step('reordenar con teclado (dnd kit)', async () => {
    const b = await titles(); const h = a.locator('[data-grip]'); const i = b.length - (await h.count());
    await h.nth(0).focus(); await a.keyboard.press('Space'); await a.waitForTimeout(300); await a.keyboard.press('ArrowDown'); await a.waitForTimeout(300); await a.keyboard.press('Space'); await a.waitForTimeout(1200);
    const c = await titles(); if (c[i + 1] !== b[i]) throw new Error(`${b.join()} -> ${c.join()}`);
  });
  await step('reordenar por menú (sin arrastrar)', async () => { const b = await titles(); await a.getByRole('button', { name: `Más acciones: ${b.at(-1)}` }).click(); await a.getByRole('menuitem', { name: 'Subir un puesto' }).click(); await a.waitForTimeout(1200); const c = await titles(); if (c.at(-2) !== b.at(-1)) throw new Error(`${b.join()} -> ${c.join()}`); });
  await shot(a, '14-panel-orden', { fullPage: true });
  await step('la noche: gráfico y vista previa', async () => { await a.getByRole('button', { name: 'La noche' }).first().click(); await a.locator('.recharts-bar-rectangle').first().waitFor({ timeout: 6000 }); await a.getByText(/^Saldrá/).waitFor({ timeout: 5000 }); });
  await axe(a, 'la noche'); await shot(a, '15-noche', { fullPage: true });
  await step('crear playlist (simulada)', async () => { await a.getByRole('button', { name: 'Crear playlist en Spotify' }).click(); await a.getByRole('link', { name: 'Abrir en Spotify' }).waitFor({ timeout: 6000 }); });
  const m = await ctx('mobile', true); await m.goto(`${d.base}/admin/`); await m.getByTestId('pin').waitFor();
  await axe(m, 'panel móvil'); await shot(m, '16-panel-movil');
  await step('móvil: lo que viene bajo el reproductor y vista activa marcada (#81)', async () => {
    const live = m.getByRole('navigation', { name: 'En directo' });
    if (await live.getByRole('button', { name: 'Reproductor' }).getAttribute('aria-current') !== 'page') throw new Error('Reproductor sin aria-current');
    const peek = m.getByRole('region', { name: 'Lo que viene' }); await peek.waitFor({ timeout: 5000 });
    const shown = await peek.locator('li p:first-child').allTextContents();
    await peek.getByRole('button', { name: /^Ver toda la cola \(\d+\)$/ }).click();
    const queue = m.locator('#sec-queue'); await queue.waitFor({ timeout: 5000 });
    const all = await queue.locator('ol > li p:first-child').allTextContents();
    if (!shown.length || shown.length > 3 || shown.join() !== all.slice(0, 3).join()) throw new Error(`${shown.join()} / ${all.join()}`);
    await poll(m, async () => await live.getByRole('button', { name: 'Cola' }).getAttribute('aria-current') === 'page' && await live.getByRole('button', { name: 'Reproductor' }).getAttribute('aria-current') === null, 'Cola sin aria-current');
    await live.getByRole('button', { name: 'Reproductor' }).click(); await peek.waitFor({ timeout: 5000 });
  });
  await step('cola móvil con votos en ambos órdenes', async () => {
    await m.getByRole('navigation', { name: 'En directo' }).getByRole('button', { name: 'Cola' }).click();
    const original = (await d.admin('GET', 'admin/status')).settings.ordering;
    const order = async (ordering) => {
      await d.admin('PUT', 'admin/settings', { ordering });
      await m.locator('#sec-queue').getByText(ordering === 'fifo' ? /^Por orden de llegada/ : /^Ordenada por votos/).waitFor({ timeout: 5000 });
    };
    try {
      for (const ordering of ['votes', 'fifo']) {
        await order(ordering);
        const row = m.locator('#sec-queue li').filter({ has: m.getByRole('button', { name: /^Más acciones/ }) }).filter({ hasText: /\d+ votos/ }).first();
        await row.waitFor({ timeout: 5000 });
        const size = await row.evaluate((li) => {
          const title = li.querySelector('p.truncate'); const artist = li.querySelector('.art-by > :first-child');
          const oldTitle = title.textContent; const oldArtist = artist.textContent;
          title.textContent = 'Domingo con toda la gente de la fiesta'; artist.textContent = 'Un artista con un nombre muy largo para esta fila';
          const box = (el) => el.getBoundingClientRect();
          const target = (el) => el && Math.min(box(el).width, box(el).height);
          const votes = li.querySelector('.sr-only').parentElement;
          const by = artist.nextElementSibling;
          const result = { title: box(title).width, artist: box(artist).width, by: box(by).right <= box(by.parentElement).right + 0.5,
            grip: target(li.querySelector('[data-grip]')), menu: target(li.querySelector('[aria-label^="Más acciones"]')), votes: target(votes), overflow: document.documentElement.scrollWidth - innerWidth };
          title.textContent = oldTitle; artist.textContent = oldArtist;
          return result;
        });
        if (size.title < 160 || size.artist < 40 || !size.by || size.menu < 44 || (ordering === 'fifo' && size.grip < 44) || !size.votes || size.overflow > 0) throw new Error(`${ordering}: ${JSON.stringify(size)}`);
      }
    } finally { await order(original).catch(() => {}); }
  });
  for (const [v, id] of [['Cola', 'cola'], ['Gente', 'gente'], ['La noche', 'noche'], ['Ajustes', 'ajustes']]) { await m.getByRole('navigation', { name: ['Cola', 'Gente'].includes(v) ? 'En directo' : 'Secciones' }).getByRole('button', { name: v }).click(); await axe(m, `móvil ${id}`); await shot(m, `17-movil-${id}`); }
  await m.context().close();

  // ---------- TV ----------
  const tl = await ctx('tv'); await tl.goto(`${d.base}/pantalla/`); await tl.getByRole('link', { name: 'Ir al panel', exact: true }).waitFor(); await axe(tl, 'pantalla sin sesión'); await shot(tl, '20-tv-bloqueada');
  await tl.context().close();
  const t = await ctx('tv', true); await t.goto(`${d.base}/pantalla/`); await t.getByAltText('Código QR para entrar a la fiesta').waitFor(); await axe(t, 'pantalla'); await t.waitForTimeout(12000); await shot(t, '21-tv');
  await step('pantalla: con la cola llena no queda hueco antes del QR (#77)', async () => {
    const gap = await t.evaluate(() => { const ol = document.querySelector('#nx')?.parentElement?.querySelector('ol'); const li = ol?.lastElementChild; return ol && li ? { gap: ol.getBoundingClientRect().bottom - li.getBoundingClientRect().bottom, more: !!ol.parentElement.querySelector('ol + p') } : null; });
    if (!gap) throw new Error('No hay cola en la pantalla');
    if (gap.more && gap.gap > 2) throw new Error(`Hueco de ${Math.round(gap.gap)} px antes del QR`);
  });
  await d.admin('POST', 'admin/summary/show', { on: true }); await t.getByRole('region', { name: 'Resumen de la noche' }).waitFor(); await axe(t, 'pantalla con resumen'); await shot(t, '22-tv-resumen');
  await step('pantalla: el aviso de pantalla completa no tapa el resumen (#77)', async () => {
    await t.reload(); const hint = t.getByText('Haz clic para pantalla completa'); await hint.waitFor({ timeout: 6000 });
    const band = await t.getByRole('region', { name: 'Resumen de la noche' }).boundingBox(); const h = await hint.boundingBox();
    if (!band || !h || h.y + h.height > band.y) throw new Error(`El aviso tapa el resumen: ${JSON.stringify({ h, band })}`);
    // sin clic: el clic pide pantalla completa y luego no se puede cambiar el tamaño de la ventana
    await hint.waitFor({ state: 'hidden', timeout: 15000 });
  });
  await t.setViewportSize({ width: 1280, height: 720 }); await shot(t, '23-tv-720'); await t.setViewportSize({ width: 1080, height: 1920 }); await shot(t, '24-tv-vertical'); await t.setViewportSize({ width: 1920, height: 1080 });

  // ---------- la canción propia, expulsión y final ----------
  const own = await ctx('mobile'); await own.addInitScript(() => localStorage.setItem('fiesta.help.seen', '1'));
  await own.goto(`${d.base}/?p=${d.pin}`); await own.getByLabel('Tu nombre').fill('Nora'); await own.getByRole('button', { name: 'Entrar' }).click();
  await step('¡Suena tu canción!', async () => {
    await own.getByRole('button', { name: 'Pon una canción' }).click(); await own.getByPlaceholder('Canción o artista').fill('jardín'); await own.locator('[role=option][aria-disabled=false]').first().click({ timeout: 6000 });
    await own.getByRole('button', { name: 'Cerrar la búsqueda' }).click();
    await a.getByRole('button', { name: 'En directo' }).first().click(); await a.locator('#sec-queue li', { hasText: 'de Nora' }).getByRole('button', { name: /^Poner la siguiente/ }).click(); await a.waitForTimeout(800);
    for (let i = 0; i < 4 && !(await own.getByText('¡Suena tu canción!').count()); i++) { await d.admin('POST', 'admin/control/skip'); await own.waitForTimeout(2500); }
    await own.getByText('¡Suena tu canción!').waitFor({ timeout: 4000 }); await shot(own, '07-tu-cancion');
  });
  await step('invitado en escritorio', async () => {
    const p = await ctx('desktop');
    try {
      await p.goto(`${d.base}/?p=${d.pin}`); await p.getByLabel('Tu nombre').fill('Alba');
      const sideBySide = async (left, right) => {
        const l = await left.boundingBox(); const r = await right.boundingBox();
        return l && r && r.x >= l.x + l.width && r.y < l.y + l.height && l.y < r.y + r.height;
      };
      await poll(p, () => sideBySide(p.locator('header'), p.locator('form')), 'El formulario no queda a la derecha');
      await axe(p, 'entrada de escritorio'); await shot(p, '30-entrada-escritorio');
      await p.getByRole('button', { name: 'Entrar' }).click(); await p.getByRole('button', { name: 'Entendido' }).click({ timeout: 5000 });
      const now = p.getByRole('region', { name: 'Ahora suena' }); const queue = p.getByRole('region', { name: 'Lo que viene' });
      const open = p.getByRole('button', { name: 'Pon una canción' });
      await poll(p, () => sideBySide(now, queue), 'La cola no queda a la derecha');
      await poll(p, async () => {
        const button = await open.boundingBox(); const q = await queue.boundingBox();
        return button && q && button.x >= q.x && button.x + button.width <= q.x + q.width && button.y + button.height <= q.y;
      }, 'Pon una canción no queda encima de la cola');
      await p.locator('.fixed.bottom-0').filter({ hasText: 'Pon una canción' }).waitFor({ state: 'hidden', timeout: 4000 });
      await axe(p, 'fiesta de escritorio'); await shot(p, '31-fiesta-escritorio');
      await open.click(); const dialog = p.getByRole('dialog', { name: 'Pon una canción' });
      await dialog.getByPlaceholder('Canción o artista').fill('luna');
      const option = dialog.locator('[role=option][aria-disabled=false]').first(); await option.waitFor({ timeout: 5000 });
      await poll(p, async () => {
        const b = await dialog.boundingBox(); const v = p.viewportSize();
        return b && b.x > 0 && b.y > 0 && b.x + b.width < v.width && b.y + b.height < v.height;
      }, 'La búsqueda toca el borde de la pantalla');
      await axe(p, 'búsqueda de escritorio'); await shot(p, '32-busqueda-escritorio');
      await option.click(); await p.keyboard.press('Escape'); await dialog.waitFor({ state: 'hidden', timeout: 4000 });
      await open.and(p.locator(':focus')).waitFor({ timeout: 4000 });
      const row = queue.getByRole('listitem').filter({ has: p.getByText(/^Tu canción · /) });
      await row.getByRole('button', { name: /^Quitar / }).click({ timeout: 5000 });
      await p.getByRole('alertdialog').getByRole('button', { name: 'Quitar', exact: true }).click();
      await row.waitFor({ state: 'detached', timeout: 5000 });
    } finally { await p.context().close(); }
  });
  await step('expulsar invitado', async () => { await a.getByRole('button', { name: 'Acciones para Oskar P' }).click(); await a.getByRole('menuitem', { name: 'Expulsar' }).click(); await axe(a, 'confirmación'); await a.getByRole('button', { name: 'Expulsar' }).click(); await g.getByText('El anfitrión te ha sacado').waitFor({ timeout: 6000 }); });
  await step('terminar fiesta y despedida', async () => {
    await own.getByRole('button', { name: 'Pon una canción' }).click(); await own.getByPlaceholder('Canción o artista').fill('playa');
    // dos canciones: si la cola está casi vacía, la primera pasa enseguida a «Ya va a sonar» y deja de contar como pendiente
    for (let i = 0; i < 2; i++) { await own.locator('[role=option][aria-disabled=false]').first().click({ timeout: 6000 }); await own.waitForTimeout(400); }
    await own.getByRole('button', { name: 'Cerrar la búsqueda' }).click();
    await own.getByRole('region', { name: 'Lo que viene' }).getByText(/^Tu canción · /).first().waitFor({ timeout: 5000 });
    await a.getByRole('button', { name: 'Terminar fiesta' }).click();
    const dialog = a.getByRole('alertdialog');
    const n = (await d.admin('GET', 'admin/status')).activeGuests;
    const text = n === 0 ? 'No hay invitados activos.' : n === 1 ? 'Sale el único invitado activo.' : `Salen los ${n} invitados activos.`;
    await dialog.getByText(text).waitFor({ timeout: 5000 });
    await dialog.getByRole('button', { name: 'Terminar fiesta' }).click(); await own.getByText('¡Gracias por venir!').first().waitFor({ timeout: 8000 });
    await poll(own, () => own.getByText(/^(Pediste \d+ y no (llegó|llegaron) a sonar|y \d+ se (quedó|quedaron) en la cola)$/).isVisible(), 'Falta la canción pendiente de Nora en su despedida');
  });
  await step('la noche de la fiesta terminada', async () => {
    await a.getByRole('heading', { name: 'La noche', exact: true }).and(a.locator(':focus')).waitFor({ timeout: 6000 });
    await a.getByRole('button', { name: '← Fiestas anteriores' }).waitFor({ timeout: 5000 });
    await a.getByRole('button', { name: 'Empezar otra fiesta' }).waitFor({ timeout: 6000 });
    await a.getByPlaceholder(/^Cumple de Lucía \(/).waitFor({ timeout: 6000 });
  });
  await step('elegir dos canciones y crear la playlist', async () => {
    await a.getByRole('radio', { name: 'Elegir a mano' }).click();
    const boxes = a.getByRole('checkbox');
    await a.getByRole('checkbox', { checked: true }).nth(1).waitFor({ timeout: 5000 });
    await a.getByRole('button', { name: 'Desmarcar todas' }).click();
    await a.getByText('Con esos filtros no sale ninguna canción.', { exact: true }).waitFor({ timeout: 5000 });
    await boxes.nth(0).check(); await boxes.nth(1).check();
    await a.getByText('Saldrán 2 canciones', { exact: true }).waitFor({ timeout: 5000 });
    await axe(a, 'la noche con selección a mano'); await shot(a, '19-noche-a-mano', { fullPage: true });
    await a.getByRole('button', { name: 'Crear playlist en Spotify' }).click();
    await a.getByText('Playlist creada con 2 canciones.').waitFor({ timeout: 6000 });
  });
  await step('volver al formulario para empezar otra fiesta', async () => {
    await a.getByRole('button', { name: 'Empezar otra fiesta' }).click();
    const name = a.getByRole('textbox', { name: 'Nombre de la fiesta' }); await name.waitFor({ timeout: 5000 });
    // un nombre neutro con la fecha, no el de la fiesta que acaba de terminar (#77)
    if (!/^Fiesta del \d{1,2} de \p{L}+$/u.test(await name.inputValue())) throw new Error(`Nombre propuesto: ${await name.inputValue()}`);
  });
  await axe(own, 'despedida'); await shot(own, '08-despedida'); await axe(t, 'pantalla final'); await shot(t, '25-tv-final'); await axe(a, 'panel sin fiesta'); await shot(a, '18-panel-sin-fiesta');
  await step('las tarjetas reflejan los presets del servidor', async () => {
    await d.admin('PUT', 'admin/presets/libre', { name: 'Libre de prueba' });
    try {
      await a.getByRole('radio', { name: /^Libre de prueba/ }).waitFor({ timeout: 5000 });
    } finally {
      await d.admin('PUT', 'admin/presets/libre', { name: 'Libre' });
      await a.getByRole('radio', { name: /^Libre Dale/ }).waitFor({ timeout: 5000 });
    }
  });
  const desktop = a.viewportSize();
  const nav = a.getByRole('navigation', { name: 'Secciones' });
  for (const [size, viewport] of [['escritorio', desktop], ['movil', { width: 390, height: 844 }]]) {
    await a.setViewportSize(viewport);
    await step(`navegación sin fiesta en ${size}`, async () => {
      await nav.getByRole('button', { name: 'Inicio' }).waitFor({ timeout: 5000 });
      for (const name of ['En directo', 'La noche', 'Ajustes', 'Ajustes de la fiesta']) await nav.getByRole('button', { name, exact: true }).waitFor({ state: 'hidden', timeout: 5000 });
    });
    for (const [label, heading, id] of [['Inicio', /^(Hola, .+|¿Montamos una fiesta\?)$/, 'inicio'], ['Nueva fiesta', 'Prepara tu fiesta', 'nueva'], ['Fiestas anteriores', 'Fiestas anteriores', 'anteriores'], ['Perfil', 'Presets', 'perfil']]) {
      await (label === 'Perfil' ? a : nav).getByRole('button', { name: label, exact: true }).click();
      await a.getByRole('heading', { name: heading, exact: true }).waitFor({ timeout: 5000 });
      if (label === 'Nueva fiesta') await a.getByRole('radio', { name: /^Fiesta en casa/, checked: true }).waitFor({ timeout: 5000 });
      if (label === 'Perfil') await a.getByRole('radiogroup', { name: 'Altavoz de la fiesta' }).getByRole('radio').first().waitFor({ timeout: 5000 });
      await axe(a, `${label} en ${size}`); await shot(a, `18-${id}-${size}`, { fullPage: true });
    }
  }
  await a.setViewportSize(desktop);
  const presets = async () => (await d.admin('GET', 'admin/status')).presets;
  const dialog = a.getByRole('dialog');
  await step('crear, editar, borrar y restaurar presets en Perfil', async () => {
    const row = (name) => a.getByRole('listitem').filter({ has: a.getByRole('heading', { name, exact: true }) });
    if (await row('Libre').getByRole('button', { name: 'Borrar' }).getAttribute('data-variant') !== 'ghost') throw new Error('Borrar sigue siendo rojo en la lista');
    await a.getByRole('button', { name: '+ Nuevo preset', exact: true }).click();
    await dialog.getByLabel('Nombre', { exact: true }).fill('Descartado'); await dialog.getByRole('button', { name: 'Cancelar' }).click();
    await dialog.waitFor({ state: 'hidden', timeout: 5000 });
    if ((await presets()).some((p) => p.name === 'Descartado')) throw new Error('Cancelar guardó el preset');
    await a.getByRole('button', { name: '+ Nuevo preset', exact: true }).click();
    await dialog.getByLabel('Nombre', { exact: true }).fill('Terraza'); await dialog.getByLabel('Descripción').fill('Al aire libre');
    await dialog.getByRole('button', { name: 'Guardar' }).click();
    await poll(a, async () => (await presets()).some((p) => p.name === 'Terraza' && p.desc === 'Al aire libre'), 'No se creó Terraza');
    await row('Terraza').getByRole('button', { name: 'Editar' }).click();
    await dialog.getByLabel('Nombre', { exact: true }).fill('Patio'); await dialog.getByRole('slider', { name: 'Canciones por invitado' }).press('End');
    await dialog.getByRole('button', { name: 'Guardar' }).click();
    await poll(a, async () => (await presets()).some((p) => p.name === 'Patio' && p.settings.maxQueuedPerGuest === 20), 'No se guardó la edición');
    for (const name of ['Patio', 'Libre']) {
      await row(name).getByRole('button', { name: 'Borrar' }).click();
      await a.getByRole('alertdialog').getByRole('button', { name: 'Borrar', exact: true }).click();
      await poll(a, async () => !(await presets()).some((p) => p.name === name), `No se borró ${name}`);
    }
    await a.getByRole('button', { name: 'Restaurar presets de fábrica' }).click();
    await a.getByRole('alertdialog').getByRole('button', { name: 'Restaurar', exact: true }).click();
    await poll(a, async () => (await presets()).map((p) => p.id).join() === 'libre,casa,grande,cena', 'No volvieron los cuatro presets');
  });
  await nav.getByRole('button', { name: 'Nueva fiesta' }).click();
  await step('el tipo de fiesta viaja de una tarjeta a otra, también a medias y sin animar si se pide', async () => {
    const card = (name) => a.locator('#sec-party').getByRole('radio', { name });
    const off = async (when) => { const wrong = await marks(a); if (wrong.length) throw new Error(`${when}: ${wrong.join(' | ')}`); };
    const trip = await travel(card(/^Cena/));
    if (trip.steps < 4) throw new Error('La marca salta en vez de viajar');
    if (trip.widest > 1.02) throw new Error(`La sombra crece hasta ${trip.widest.toFixed(2)} tarjetas`);
    await off('al llegar');
    // cambiar de idea a mitad de camino
    await card(/^Libre/).click(); await a.waitForTimeout(120); await card(/^Fiesta grande/).click(); await off('a medias');
    await a.keyboard.press('ArrowLeft'); await a.getByRole('radio', { name: /^Fiesta en casa/, checked: true }).waitFor({ timeout: 2000 }); await off('con las flechas');
    await a.emulateMedia({ reducedMotion: 'reduce' });
    try { if ((await travel(card(/^Cena/))).steps > 2) throw new Error('Se mueve aunque se pida menos movimiento'); await off('sin animar'); } finally { await a.emulateMedia({ reducedMotion: null }); }
    await card(/^Fiesta en casa/).click();
  });
  await step('nueva fiesta: «Nuevo preset» en la rejilla y reglas sin panel dentro del panel (#82)', async () => {
    const party = a.locator('#sec-party');
    for (const size of [desktop, { width: 800, height: 900 }]) {
      await a.setViewportSize(size);
      await poll(a, async () => {
        const plus = await party.getByRole('button', { name: 'Nuevo preset', exact: true }).boundingBox();
        const tops = await party.getByRole('radio').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
        return plus && tops.length === 4 && tops.some((y) => Math.abs(y - Math.round(plus.y)) < 2);
      }, `«Nuevo preset» queda solo en su fila a ${size.width}px`);
    }
    await a.setViewportSize(desktop);
    await a.getByRole('button', { name: 'Ajustar antes de empezar' }).click();
    await party.getByRole('heading', { name: 'Reglas de la cola' }).waitFor({ timeout: 5000 });
    if (await party.locator('section h2').count()) throw new Error('Las reglas siguen siendo paneles dentro del panel');
    await a.getByRole('button', { name: 'Ajustar antes de empezar' }).click();
  });
  await step('las opciones se leen al pulsarlas con el ratón y el interruptor se anima aunque gire el color (#151)', async () => {
    const party = a.locator('#sec-party');
    await a.getByRole('button', { name: 'Ajustar antes de empezar' }).click();
    const groups = party.getByRole('radiogroup').filter({ has: a.locator('.mark') }); const n = await groups.count();
    if (n < 3) throw new Error(`Solo hay ${n} grupos de opciones`);
    for (let i = 0; i < n; i++) for (const option of (await groups.nth(i).getByRole('radio').all()).reverse()) {
      await option.click();
      const wrong = await marks(a); if (wrong.length) throw new Error(wrong.join(' | '));
    }
    const trip = await travel(groups.first().getByRole('radio').last());
    if (trip.steps < 3) throw new Error('La marca de las opciones salta');
    if (trip.widest > 1.02) throw new Error(`La marca de las opciones se estira hasta ${trip.widest.toFixed(2)}`);
    const stuck = await frozen(a); if (stuck.length) throw new Error(`Sin movimiento mientras gira el color: ${stuck.join(', ')}`);
    const places = await party.getByRole('switch').first().evaluate(async (el) => {
      const seen = new Set(); const end = performance.now() + 400;
      document.documentElement.dataset.turning = ''; el.click();
      while (performance.now() < end) { await new Promise(requestAnimationFrame); seen.add(Math.round(el.firstElementChild.getBoundingClientRect().left)); }
      delete document.documentElement.dataset.turning; return seen.size;
    });
    if (places < 3) throw new Error('El interruptor salta mientras gira el color');
    await party.getByRole('radio', { name: /^Libre/ }).click(); await party.getByRole('radio', { name: /^Fiesta en casa/ }).click();
    await a.getByRole('button', { name: 'Ajustar antes de empezar' }).click();
  });
  await step('el diálogo de preset deja Cancelar y Guardar a la vista en el móvil (#82)', async () => {
    await a.setViewportSize({ width: 390, height: 700 });
    await a.locator('#sec-party').getByRole('button', { name: 'Nuevo preset', exact: true }).click();
    for (const name of ['Cancelar', 'Guardar']) {
      const b = await dialog.getByRole('button', { name, exact: true }).boundingBox();
      if (!b || b.y < 0 || b.y + b.height > 700) throw new Error(`${name} no se ve sin desplazar: ${JSON.stringify(b)}`);
    }
    await axe(a, 'diálogo de preset en el móvil'); await shot(a, '19-preset-dialogo-movil');
    await dialog.getByRole('button', { name: 'Cancelar' }).click(); await dialog.waitFor({ state: 'hidden', timeout: 5000 });
    await a.setViewportSize(desktop);
  });
  await step('empezar una cena con un límite propio', async () => {
    await a.getByRole('radio', { name: /^Cena tranquila/ }).click();
    await a.getByRole('button', { name: 'Ajustar antes de empezar' }).click();
    await a.getByRole('slider', { name: 'Canciones por invitado' }).press('ArrowRight');

    const expected = { ordering: 'fifo', maxQueuedPerGuest: 3, addCooldownSec: 30, skipMode: 'admin', skipVoteMode: 'pct', skipVotePct: 50, pauseMode: 'admin', noRepeatMin: 120, maxDurationMin: 10, allowExplicit: false, controlCooldownSec: 20, globalControlCooldownSec: 8, allowAdd: true, skipVoteFixed: 3 };
    await a.getByRole('button', { name: 'Guardar como preset nuevo' }).click();
    await dialog.getByLabel('Nombre', { exact: true }).fill('Mi cena'); await dialog.getByRole('button', { name: 'Guardar' }).click();
    const matches = (settings) => Object.entries(expected).every(([k, v]) => settings[k] === v);
    await poll(a, async () => (await presets()).some((p) => p.name === 'Mi cena' && matches(p.settings)), 'No se guardaron los ajustes de la cena');
    await a.getByRole('radio', { name: /^Mi cena/ }).waitFor({ timeout: 5000 });
    // al cerrarse, el diálogo devuelve el foco tras su animación: esperar a que se quede quieto para que no lo robe tras la flecha
    await dialog.waitFor({ state: 'hidden', timeout: 5000 });
    await poll(a, async () => { const f = () => a.evaluate(() => { const e = document.activeElement; return e ? `${e.tagName}|${e.textContent?.slice(0, 40)}` : ''; }); const x = await f(); await a.waitForTimeout(300); return x === await f(); }, 'El foco no se estabilizó');
    await a.getByRole('radio', { name: /^Cena tranquila/ }).press('ArrowRight');
    await a.getByRole('radio', { name: /^Mi cena/, checked: true }).and(a.locator(':focus')).waitFor({ timeout: 5000 });
    await a.getByRole('button', { name: 'Empezar fiesta', exact: true }).click();
    await poll(a, async () => { const st = await d.admin('GET', 'admin/status'); return st.party?.active && matches(st.settings); }, 'La cena no empezó con los ajustes elegidos');
    await a.getByTestId('pin').waitFor({ timeout: 5000 });
  });
  await step('confirmar nuevo PIN cambia el PIN y saca a todos (#78)', async () => {
    const guest = await ctx('mobile'); await guest.addInitScript(() => localStorage.setItem('fiesta.help.seen', '1'));
    const pin = await a.getByTestId('pin').textContent();
    await guest.goto(`${d.base}/?p=${pin}`); await guest.getByLabel('Tu nombre').fill('Ana'); await guest.getByRole('button', { name: 'Entrar' }).click();
    await guest.getByRole('button', { name: 'Pon una canción' }).first().waitFor({ timeout: 6000 });
    await a.getByRole('checkbox', { name: 'Al cambiar el PIN, expulsar a todos' }).check(); await a.getByRole('button', { name: 'Nuevo PIN' }).click();
    const dialog = a.getByRole('alertdialog', { name: '¿PIN nuevo y sacar a todos?' }); await dialog.waitFor({ timeout: 4000 });
    await dialog.getByRole('button', { name: 'Cambiar PIN y sacar a todos' }).click();
    await poll(a, async () => (await a.getByTestId('pin').textContent()) !== pin, 'No cambió el PIN');
    await guest.getByText('El anfitrión te ha sacado').waitFor({ timeout: 8000 });
    await guest.context().close();
  });
  await step('invitado, panel y pantalla en inglés', async () => {
    const guest = await ctx('mobile', false, 'en-US');
    const context = guest.context();
    try {
      const status = await d.admin('GET', 'admin/status');
      const names = [status.party.name, 'Alex', ...status.guests.map((g) => g.name), ...d.cat.flatMap((track) => [track.name, ...track.artists.map((artist) => artist.name)])].filter(Boolean).sort((a, b) => b.length - a.length);
      const verify = async (page, view) => {
        await poll(page, async () => (await page.locator('html').getAttribute('lang')) === 'en', 'No se aplicó el inglés');
        await poll(page, async () => {
          let copy = await page.locator('body').innerText();
          for (const name of names) copy = copy.replaceAll(name, '');
          return !/canci[óo]n|fiesta en marcha|invitad|pon una|ahora suena|ajustes|\bcola\b|\bvotos?\b|saltar|entrar/i.test(copy);
        }, `Queda texto en español en ${view}`);
        await axe(page, `inglés: ${view}`); await shot(page, `40-en-${view}`);
      };
      await guest.goto(`${d.base}/?p=${status.party.pin}`);
      if (await guest.evaluate(() => localStorage.getItem('fiesta.lang')) !== null) throw new Error('Ya había un idioma guardado');
      await guest.getByLabel('Party PIN').fill(status.party.pin === '0000' ? '1111' : '0000'); await guest.getByLabel('Your name').fill('Alex');
      await guest.getByRole('button', { name: 'Join', exact: true }).click(); await guest.getByText(/^Wrong PIN\./).waitFor({ timeout: 4000 });
      await guest.getByRole('group', { name: 'Language' }).getByRole('button', { name: 'ES', exact: true }).click();
      await guest.getByRole('button', { name: 'Entrar', exact: true }).click(); await guest.getByText(/^PIN incorrecto\./).waitFor({ timeout: 4000 });
      await guest.getByRole('group', { name: 'Idioma' }).getByRole('button', { name: 'EN', exact: true }).click();
      await guest.getByLabel('Party PIN').fill(status.party.pin); await guest.getByRole('button', { name: 'Join', exact: true }).click();
      await guest.getByRole('button', { name: 'Got it' }).click({ timeout: 6000 });
      await guest.getByRole('dialog').waitFor({ state: 'hidden', timeout: 6000 });
      await guest.getByRole('heading', { name: 'Up next' }).waitFor({ timeout: 6000 });
      await verify(guest, 'invitado');

      const panel = await context.newPage(); await panel.setViewportSize({ width: 1440, height: 900 }); await panel.goto(`${d.base}/admin/`);
      await panel.getByLabel('Admin key').fill(d.key); await panel.getByRole('button', { name: 'Sign in' }).click();
      await panel.getByTestId('pin').waitFor({ timeout: 6000 }); await verify(panel, 'panel');
      const tv = await context.newPage(); await tv.setViewportSize({ width: 1920, height: 1080 }); await tv.goto(`${d.base}/pantalla/`);
      await tv.getByAltText('Scan this QR code to join the party').waitFor({ timeout: 6000 }); await verify(tv, 'pantalla');

      await step('el idioma cambia desde la ayuda y se conserva al recargar', async () => {
        await guest.getByRole('button', { name: 'How it works' }).click();
        await guest.getByRole('group', { name: 'Language' }).getByRole('button', { name: 'ES', exact: true }).click();
        await guest.getByRole('dialog', { name: 'Cómo funciona' }).waitFor({ timeout: 6000 });
        await guest.getByRole('button', { name: 'Entendido' }).click(); await guest.reload();
        await guest.getByRole('heading', { name: 'Lo que viene' }).waitFor({ timeout: 6000 });
        await poll(guest, async () => (await guest.locator('html').getAttribute('lang')) === 'es', 'No se conservó el español');
      });
    } finally { await context.close(); }
  });
} catch (e) { bad++; console.log('ERROR', e.message); }
check(!errors.length, 'sin errores de consola', [...new Set(errors)].join(' | '));
await browser.close(); await d.stop();
console.log(bad ? `\n${bad} fallos` : '\nTodo en orden');
process.exit(bad ? 1 : 0);
