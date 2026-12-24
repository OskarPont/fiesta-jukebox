import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Arranca el servidor de verdad (`node src/server.js`), como en Docker, y espera a que responda.
const server = fileURLToPath(new URL('../../src/server.js', import.meta.url));

async function boot(mode, port) {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'fiesta-boot-'));
  const child = spawn(process.execPath, [server], {
    env: { ...process.env, FIESTA_MODE: mode, SPOTIFY_MOCK: '1', PORT: String(port), DATA_DIR: data, BASE_PATH: '/fiesta',
      PUBLIC_URL: `http://127.0.0.1:${port}/fiesta`, ADMIN_KEY: 'clave-de-arranque-123', COOKIE_SECRET: 'secreto-de-arranque-de-32-caracteres!' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let out = ''; child.stdout.on('data', (d) => { out += d; }); child.stderr.on('data', (d) => { out += d; });
  // al cerrarse guarda por última vez: hasta que no sale, su carpeta no se puede borrar
  const stop = async () => {
    if (child.exitCode === null && child.signalCode === null) { child.kill(); await once(child, 'exit', { signal: AbortSignal.timeout(10000) }); }
    fs.rmSync(data, { recursive: true, force: true });
  };
  try {
    for (let i = 0; i < 100; i++) {
      if (child.exitCode !== null) throw new Error(`el servidor salió (${child.exitCode}): ${out}`);
      const r = await fetch(`http://127.0.0.1:${port}/fiesta/api/health`).catch(() => null);
      if (r?.ok) return { stop, out: () => out };
      await new Promise((s) => setTimeout(s, 100));
    }
    throw new Error('el servidor no respondió: ' + out);
  } catch (e) { await stop(); throw e; }
}

test('node src/server.js arranca en modo público (/api/health y búsqueda de códigos)', async () => {
  const s = await boot('public', 3291);
  try {
    // sin depender de la compilación de la web: esta ruta solo existe en el modo público
    const r = await fetch('http://127.0.0.1:3291/fiesta/api/parties/zzzzzz');
    assert.equal(r.status, 404);
    assert.equal((await r.json()).error, 'no_party');
    assert.doesNotMatch(s.out(), /unsettled top-level await/);
  } finally { await s.stop(); }
});

test('node src/server.js arranca en modo personal', async () => {
  const s = await boot('personal', 3292);
  try { assert.equal((await fetch('http://127.0.0.1:3292/fiesta/api/party')).status, 200); } finally { await s.stop(); }
});
