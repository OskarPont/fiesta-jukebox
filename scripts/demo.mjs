// Demo local: servidor con Spotify simulado, una fiesta en marcha e invitados de mentira que piden, votan y dan like.
// Uso: npm run demo   (http://127.0.0.1:3100/fiesta/). Los datos son temporales.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const DEMO_KEY = 'clave-demo-fiesta'; // solo para esta demo en local

/** Prepara el entorno ANTES de cargar el servidor (config.js lee process.env al importarse). */
export async function startDemo({ port = 3100, seed = true, key = DEMO_KEY } = {}) {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'fiesta-demo-'));
  const base = `http://127.0.0.1:${port}/fiesta`;
  Object.assign(process.env, { SPOTIFY_MOCK: '1', PORT: String(port), DATA_DIR: data, ADMIN_KEY: key, COOKIE_SECRET: 'secreto-de-demo-local-de-32-caracteres', BASE_PATH: '/fiesta', PUBLIC_URL: base });
  const { createApp } = await import('../src/server.js');
  const { buildCatalog } = await import('../src/spotify-mock.js');
  const { app, engine } = await createApp();
  await app.listen({ port, host: '127.0.0.1' });
  engine.start();

  const client = () => {
    const jar = new Map();
    return async (method, p, body) => {
      for (let i = 0; i < 8; i++) {
        const r = await fetch(`${base}/api/${p}`, { method, redirect: 'manual', headers: { ...(method === 'POST' || method === 'PUT' ? { 'content-type': 'application/json' } : {}), cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') }, body: method === 'POST' || method === 'PUT' ? JSON.stringify(body ?? {}) : undefined });
        for (const c of r.headers.getSetCookie()) { const [k, v] = c.split(';')[0].split('='); jar.set(k, v); }
        if (r.status === 429) { await new Promise((s) => setTimeout(s, 1100)); continue; }
        const j = await r.json().catch(() => null);
        if (r.status >= 400) throw new Error(`${method} ${p}: ${r.status} ${JSON.stringify(j)}`);
        return j;
      }
      throw new Error(`${p}: demasiadas peticiones`);
    };
  };
  const out = { app, base, key, client, admin: null, guests: {}, pin: null, cat: buildCatalog(), stop: async () => { await app.close(); fs.rmSync(data, { recursive: true, force: true }); } };
  if (!seed) return out;

  const sleep = (ms) => new Promise((s) => setTimeout(s, ms));
  const admin = client(); out.admin = admin;
  await admin('POST', 'admin/login', { key });
  await admin('GET', 'spotify/login');
  for (let i = 0; i < 40; i++) { const d = (await admin('GET', 'admin/devices')).devices; if (d.length) { await admin('POST', 'admin/device', { deviceId: d[0].id }); break; } await sleep(100); }
  await admin('POST', 'admin/party/start', { name: 'Cumple de Lucía' });
  out.pin = (await admin('GET', 'admin/status')).party.pin;
  await admin('PUT', 'admin/settings', { addCooldownSec: 0, controlCooldownSec: 0, globalControlCooldownSec: 0, maxQueuedPerGuest: 8, noRepeatMin: 0 });
  for (const n of ['Lucía', 'Marc', 'Carla', 'Pau', 'Íñigo']) { out.guests[n] = client(); await out.guests[n]('POST', 'join', { pin: out.pin, name: n }); }
  const G = out.guests; const T = out.cat;
  out.add = async (who, t) => { await G[who]('GET', `search?q=${encodeURIComponent(t.name.toLowerCase())}`); return (await G[who]('POST', 'queue', { uri: t.uri })).item.qid; };
  const playing = async (t) => { for (let i = 0; i < 150; i++) { if ((await (await fetch(`${base}/api/_mock/state`)).json()).state.nowPlaying === t.name) return; await sleep(100); } throw new Error('no suena ' + t.name); };
  await out.add('Marc', T[0]); await out.add('Carla', T[1]); await out.add('Íñigo', T[2]);
  await playing(T[0]); for (const w of ['Carla', 'Pau', 'Íñigo']) await G[w]('POST', 'nowplaying/like');
  await admin('POST', 'admin/control/skip'); await playing(T[1]); for (const w of ['Marc', 'Pau']) await G[w]('POST', 'nowplaying/like');
  await admin('POST', 'admin/control/skip'); await playing(T[2]);
  const Q = {};
  for (const [w, i] of [['Pau', 3], ['Lucía', 5], ['Carla', 6], ['Marc', 7], ['Lucía', 9], ['Íñigo', 10], ['Pau', 11]]) Q[i] = await out.add(w, T[i]);
  for (const [w, i] of [['Marc', 3], ['Carla', 3], ['Íñigo', 3], ['Marc', 5], ['Carla', 5], ['Pau', 6], ['Lucía', 6], ['Íñigo', 7]]) await G[w]('POST', `queue/${Q[i]}/vote`).catch(() => {});
  for (const w of ['Marc', 'Carla', 'Pau', 'Lucía']) await G[w]('POST', 'nowplaying/like').catch(() => {});
  return out;
}

if (process.argv[1]?.endsWith('demo.mjs')) {
  const d = await startDemo();
  console.log(`fiesta (rediseño) lista\n  Invitado: ${d.base}/?p=${d.pin}\n  Panel:    ${d.base}/admin/   clave: ${d.key}\n  Pantalla: ${d.base}/pantalla/`);
  // la fiesta sigue viva: alguien pide, vota o da like cada pocos segundos (si lo rechaza el servidor, no pasa nada)
  const names = Object.keys(d.guests); const pick = (a) => a[Math.floor(Math.random() * a.length)];
  setInterval(async () => {
    const who = pick(names);
    try {
      const st = await d.admin('GET', 'admin/status');
      if (!st.party?.active) return;
      const r = Math.random();
      if (r < 0.3) await d.guests[who]('POST', 'nowplaying/like');
      else if (r < 0.6) { const s = await (await fetch(`${d.base}/api/_mock/state`)).json(); if (s.state.queue.length < 7) await d.add(who, pick(d.cat.slice(0, 40))); }
    } catch { /* límite, repetida o expulsado */ }
  }, 12000);
  process.on('SIGINT', async () => { await d.stop(); process.exit(0); });
  process.on('SIGTERM', async () => { await d.stop(); process.exit(0); });
}
