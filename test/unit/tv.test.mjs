// La tele vinculada con un código (#114): qué puede ver, qué no puede hacer y cuándo deja de valer.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { CODE_MINUTES, TV_DAYS } from '../../src/tv.js';
import { GUEST, HOST, PARTY, filesIn, join, setup } from './public-setup.mjs';

/** Una tele nueva: su cookie y el código que enseña. */
async function tele(s) {
  const r = await s.ok('api/tv', {});
  assert.match(r.headers['set-cookie'], /^fiesta_tv=.*Path=\/f; HttpOnly; Secure; SameSite=Lax/);
  const cookie = s.cookieOf(r);
  return { cookie, code: r.json().code, status: async () => (await s.ok('api/tv', {}, cookie)).json() };
}
const link = (s, cookie, code) => s.call('api/tv/link', { code }, cookie);
async function linkedTele(s, h) {
  const tv = await tele(s);
  assert.equal((await link(s, h.cookie, tv.code)).statusCode, 200);
  assert.deepEqual(await tv.status(), { linked: true });
  return tv;
}
/** Los avisos que recibe la tele, uno a uno. */
async function watch(t, url, cookie) {
  const stop = new AbortController();
  t.after(() => stop.abort());
  const res = await fetch(url + 'api/tv/events', { headers: { cookie }, signal: AbortSignal.any([stop.signal, AbortSignal.timeout(15000)]) });
  assert.equal(res.status, 200);
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let text = '';
  return {
    /** El siguiente estado que cumpla `want`; null si el servidor corta. */
    until: async (want) => {
      for (;;) {
        const end = text.indexOf('\n\n');
        if (end >= 0) {
          const [, event, data] = text.slice(0, end).match(/^event: (\w+)\ndata: (.*)$/s) || [];
          text = text.slice(end + 2);
          if (event === 'state' && want(JSON.parse(data))) return JSON.parse(data);
          continue;
        }
        const { value, done } = await reader.read();
        if (done) return null;
        text += value;
      }
    },
  };
}

test('el código sirve una vez, caduca y no se guarda en el disco', async (t) => {
  const s = await setup(t);
  const h = await s.host();
  const tv = await tele(s);
  assert.match(tv.code, /^\d{6}$/);
  assert.deepEqual(await tv.status(), { linked: false, code: tv.code });   // al preguntar otra vez sigue siendo el mismo
  for (const { name, text } of await filesIn(s.data)) assert.ok(!text.includes(tv.code), name);

  assert.equal((await link(s, '', tv.code)).statusCode, 401);              // hace falta la cuenta
  assert.equal((await s.call('api/tv/link', { code: tv.code }, h.cookie, { origin: 'https://evil.example' })).statusCode, 403);
  const spaced = tv.code.slice(0, 3) + ' ' + tv.code.slice(3);
  assert.equal((await link(s, h.cookie, spaced)).statusCode, 200);
  assert.deepEqual(await tv.status(), { linked: true });
  assert.equal((await link(s, h.cookie, tv.code)).statusCode, 400);

  const late = await tele(s);
  await s.later(CODE_MINUTES / 60);
  const r = await link(s, h.cookie, late.code);
  assert.equal(r.statusCode, 400);
  assert.equal(r.json().error, 'bad_code');
  assert.equal((await s.ok('api/tv', {}, late.cookie)).json().linked, false);
  // tampoco vale en el rato que tarda la limpieza
  const uncleaned = await tele(s);
  s.skip(CODE_MINUTES / 60);
  assert.equal((await link(s, h.cookie, uncleaned.code)).statusCode, 400);
});

test('hay límite para probar códigos y para pedirlos', async (t) => {
  const s = await setup(t);
  const h = await s.host();
  const tv = await tele(s);
  for (const code of ['', null, 5, { a: 1 }, 'abcdef', '12345', '1234567', tv.code + '0', '0' + tv.code, tv.code.slice(1)]) assert.equal((await link(s, h.cookie, code)).statusCode, 400);
  assert.equal((await link(s, h.cookie, tv.code)).statusCode, 429);        // ni con el bueno, hasta que pase un rato
  let last;
  for (let i = 0; i < 30; i++) last = await s.call('api/tv', {});
  assert.equal(last.statusCode, 429);
  await s.later(10 / 60);
  const fresh = await tele(s);
  assert.equal((await link(s, h.cookie, fresh.code)).statusCode, 200);
});

test('una tele vinculada solo mira', async (t) => {
  const s = await setup(t);
  const h = await s.host();
  await h.admin('party/start', { name: PARTY });
  const tv = await linkedTele(s, h);
  const token = tv.cookie.split('=')[1];
  // ni con su cookie ni poniéndola en el sitio de las otras
  for (const cookie of [tv.cookie, 'fiesta_session=' + token, 'fiesta_admin=' + token, 'fiesta_guest=' + token]) {
    assert.equal((await s.ok('api/account', undefined, cookie)).json().user, null);
    assert.equal((await s.ok('api/access', undefined, cookie)).json().signedIn, false);
    for (const route of ['status', 'history', 'qr.svg', 'relay']) assert.equal((await s.call(`w/${h.code}/api/admin/${route}`, undefined, cookie)).statusCode, 401, route);
    for (const route of ['party/stop', 'party/code', 'summary/show', 'settings']) assert.equal((await s.call(`w/${h.code}/api/admin/${route}`, {}, cookie)).statusCode, 401, route);
    assert.equal((await s.call(`w/${h.code}/api/events?view=admin`, undefined, cookie)).statusCode, 401);
    assert.equal((await s.call('api/parties', {}, cookie)).statusCode, 401);
    assert.equal((await s.call('api/account/revoke', { id: 'all' }, cookie)).statusCode, 401);
    assert.equal((await s.call('panel/', undefined, cookie)).statusCode, 302);
    assert.equal((await link(s, cookie, '000000')).statusCode, 401);
  }
  // y las cookies de los demás no abren la tele
  for (const cookie of ['', h.cookie, 'fiesta_tv=otra']) for (const route of ['api/tv/events', 'api/tv/qr.svg']) assert.equal((await s.call(route, undefined, cookie)).statusCode, 401, route);
  assert.match((await s.ok('api/tv/qr.svg', undefined, tv.cookie)).body, /^<svg/);
});

test('enseña la fiesta, espera a la siguiente y se corta al desvincularla', async (t) => {
  const s = await setup(t);
  const h = await s.host();
  const { party } = (await h.admin('party/start', { name: PARTY })).json();
  const guest = await join(s, party.code);
  const [song] = (await guest.api('search?q=fuego')).json().results;
  assert.equal((await guest.api('queue', { uri: song.uri })).statusCode, 200);
  const tv = await linkedTele(s, h);
  const live = await watch(t, await s.listen(), tv.cookie);

  const first = await live.until((st) => st.queue.length || st.nowPlaying);
  assert.deepEqual(Object.keys(first), ['serverNow', 'party', 'timeScale', 'publicHost', 'status', 'code', 'nowPlaying', 'queue', 'summary']);
  assert.equal(first.party.name, PARTY);
  assert.equal(first.code, party.code);
  const mine = first.queue[0] || first.nowPlaying;
  assert.equal(mine.by, GUEST);
  // nada de la cuenta, del panel ni de los invitados
  const text = JSON.stringify(first);
  for (const secret of [HOST, h.code, '"pin"', 'guests', 'clientId', 'presets', 'deviceName', 'token']) assert.ok(!text.includes(secret), secret);
  assert.equal(first.summary, null);
  await h.admin('summary/show', { on: true });
  assert.equal((await live.until((st) => st.summary)).summary.name, PARTY);
  await h.admin('summary/show', { on: false });

  // al terminar no se corta: espera, y enseña la siguiente con su código nuevo
  await h.admin('party/stop', {});
  const over = await live.until((st) => !st.party.active);
  assert.equal(over.code, undefined);
  assert.equal((await s.call('api/tv/qr.svg', undefined, tv.cookie)).statusCode, 404);
  const next = (await h.admin('party/start', { name: 'La siguiente' })).json().party;
  assert.equal((await live.until((st) => st.party.active)).code, next.code);

  // el anfitrión la ve en su cuenta y la quita
  const { tvs } = (await s.ok('api/account', undefined, h.cookie)).json().user;
  assert.deepEqual(tvs.map((x) => Object.keys(x)), [['id', 'linked']]);
  await s.ok('api/account/revoke', { id: tvs[0].id }, h.cookie);
  assert.equal(await live.until(() => false), null);
  assert.equal((await tv.status()).linked, false);
  assert.ok((await s.ok('api/account', undefined, h.cookie)).json().user.sessions.length, 'la sesión del anfitrión sigue');
});

test('caduca a los 30 días sin usarla, y se va al cerrar todo o borrar la cuenta', async (t) => {
  const s = await setup(t);
  const h = await s.host();
  const tv = await linkedTele(s, h);
  await s.restart();
  assert.deepEqual(await tv.status(), { linked: true });
  // usándola se renueva, también la cookie
  await s.later((TV_DAYS - 1) * 24);
  const r = await s.ok('api/tv', {}, tv.cookie);
  assert.deepEqual(r.json(), { linked: true });
  assert.match(r.headers['set-cookie'], new RegExp(`^${tv.cookie};.*Max-Age=${TV_DAYS * 86400}`));
  await s.later((TV_DAYS - 1) * 24);
  assert.deepEqual(await tv.status(), { linked: true });
  s.skip(TV_DAYS * 24);
  for (const route of ['api/tv/qr.svg', 'api/tv/events']) assert.equal((await s.call(route, undefined, tv.cookie)).statusCode, 401, route);
  assert.equal((await tv.status()).linked, false);

  await h.login();
  // otra cuenta no puede quitarla
  const mine = await linkedTele(s, h);
  const [{ id }] = (await s.ok('api/account', undefined, h.cookie)).json().user.tvs;
  const other = await s.host('otro@example.org');
  await s.ok('api/account/revoke', { id }, other.cookie);
  assert.deepEqual(await mine.status(), { linked: true });
  await s.ok('api/account/revoke', { id: 'all' }, h.cookie);
  assert.equal((await mine.status()).linked, false);
  await h.login();
  const last = await linkedTele(s, h);
  await s.ok('api/account/delete', { email: HOST }, h.cookie);
  assert.equal((await last.status()).linked, false);
});

test('la portada lleva a las teles a su página, y a nadie más', async (t) => {
  const s = await setup(t);
  await fs.mkdir(s.pages + '/inicio', { recursive: true });
  await fs.writeFile(s.pages + '/inicio/index.html', 'portada');
  const open = (agent) => s.call('inicio/', undefined, '', { 'user-agent': agent });
  for (const agent of ['Mozilla/5.0 (Linux; NetCast; U) AppleWebKit/537.36 Chrome/79.0.3945.79 Safari/537.36 SmartTV/10.0 Colt/2.0', 'Mozilla/5.0 (Web0S; Linux/SmartTV) AppleWebKit/537.36 Chrome/94.0 Safari/537.36',
    'Mozilla/5.0 (SMART-TV; LINUX; Tizen 5.0) AppleWebKit/537.36 Version/5.0 TV Safari/537.36', 'Mozilla/5.0 (Linux; Android 9; BRAVIA 4K GB) Chrome/90 Safari/537.36', 'Mozilla/5.0 (Linux; Android 9; AFTMM) Silk/98 Safari/537.36']) assert.equal((await open(agent)).headers.location, '/f/tv/', agent);
  for (const agent of ['', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) Version/18.5 Mobile Safari/604.1', 'Mozilla/5.0 (Linux; Android 15; Pixel 9) Chrome/140 Mobile Safari/537.36', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140 Safari/537.36']) assert.equal((await open(agent)).body, 'portada', agent);
  assert.equal((await s.call('tv')).headers.location, '/f/tv/');
  for (const file of ['otra.js', '..%2Findex.html', 'index.html']) assert.equal((await s.call('tv/' + file)).statusCode, 404, file);
});

// La página de la tele no pasa por el compilador: lo que se escribe es lo que tiene que entender un navegador de 2016.
test('la página de la tele no usa nada moderno', async () => {
  const read = (name) => fs.readFile(new URL('../../web/public/tv/' + name, import.meta.url), 'utf8');
  const js = await read('tv.js');
  const code = js.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/'(?:[^'\\\n]|\\.)*'/g, "''").replace(/ \/\/.*$/gm, '');
  const modern = /=>|`|\?\.(?!\d)|\?\?|\*\*|\.\.\.|\b(?:const|let|class|async|await|fetch|Promise|Symbol|of|import|export|URLSearchParams|IntersectionObserver|ResizeObserver)\b|\.(?:includes|padStart|find|findIndex|fill|append|prepend|remove|replaceChildren|closest|matches|flat|flatMap|entries|from|assign|startsWith|endsWith|repeat|at)\(/g;
  assert.deepEqual(code.match(modern), null);
  assert.ok(modern.test('a => b') && !js.includes('innerHTML = ask'), 'la propia prueba funciona');
  assert.equal(js.match(/innerHTML/g).length, 1, 'solo los iconos entran como HTML');

  const css = (await read('tv.css')).replace(/\/\*[\s\S]*?\*\//g, '');
  assert.deepEqual(css.match(/var\(|--[a-z]|oklch|color-mix|clamp\(|\b(?:min|max)\(|dvh|svh|\binset\b|(?:^|[\s;{])(?:row-|column-)?gap\s*:|display:\s*grid|grid-|(?<!-)\baspect-ratio\s*:|@layer|@container|@supports|:is\(|:where\(|:has\(|&|text-wrap|(?:^|[\s;{])(?:scale|translate|rotate)\s*:/gm), null);

  // los dos idiomas dicen lo mismo, con los mismos huecos
  const { es, en } = new Function('return ' + js.match(/var TEXT = (\{[\s\S]*?\n {2}\})\[LANG\]/)[1])();
  assert.deepEqual(Object.keys(es), Object.keys(en));
  for (const key of Object.keys(es)) {
    assert.equal(typeof es[key], typeof en[key], key);
    assert.equal(String(es[key]).includes('{x}'), String(en[key]).includes('{x}'), key);
    assert.ok(js.includes('TEXT.' + key) || js.includes(`'${key}'`), key + ' no se usa');
  }
});
