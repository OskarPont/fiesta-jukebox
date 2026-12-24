// La canción que suena justo cuando acaba la fiesta también es de la fiesta (#86).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { makeAdminCookie } from '../../src/auth.js';
import { config } from '../../src/config.js';
import { createApp } from '../../src/server.js';
import { GUEST, PARTY, join, setup } from './public-setup.mjs';

const SECRET = 'secreto-de-prueba-de-32-caracteres!!';

/** Una instalación personal con reloj simulado, una fiesta y dos invitados. */
async function personal(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'last-song-'));
  let clock = Date.now();
  const r = await createApp({ ...config, MOCK: true, DATA_DIR: dir, ADMIN_KEY: 'clave-de-prueba-123456', COOKIE_SECRET: SECRET }, { now: () => clock });
  t.after(async () => { await r.app.close(); await fs.rm(dir, { recursive: true, force: true }); });
  const call = async (method, route, payload, cookie = `fiesta_admin=${makeAdminCookie(SECRET)}`) => {
    const res = await r.app.inject({ method, url: '/fiesta/api/' + route, headers: { cookie }, payload });
    assert.equal(res.statusCode, 200, route + ' ' + res.body);
    return res.json();
  };
  const start = (name = PARTY) => call('POST', 'admin/party/start', { name });
  await start();
  const enter = (name) => r.party.join({ pin: r.store.state.party.pin, name });
  const [laura, marc] = [enter('Laura'), enter('Marc')];
  /** Suena una canción pedida por `by` que llevaba `seconds` segundos la última vez que se miró. */
  const play = (seconds, by, extra) => { r.store.state.nowPlaying = playing(clock, seconds, by, extra); };
  return { ...r, call, start, laura, marc, play, wait: (seconds) => { clock += seconds * 1000; }, now: () => clock,
    stop: () => call('POST', 'admin/party/stop', {}),
    goodbye: async (guest) => (await call('GET', 'party', undefined, 'fiesta_guest=' + guest.token)).farewell };
}
const playing = (at, seconds, by, extra) => ({
  trackId: 'ultima', uri: 'spotify:track:ultima', name: 'La última', artists: ['X'], image: null, durationMs: 200000, progressMs: seconds * 1000, maxProgress: seconds * 1000,
  isPlaying: true, at, fromQueue: by && { addedBy: { id: by.id, name: by.name } }, skipVotes: [], skipped: false, playLikes: [], queueLikes: 0, addedAt: null, filler: null, ...extra });

test('la canción que suena al terminar cuenta en la despedida y en el resumen', async (t) => {
  const p = await personal(t);
  p.play(25, p.laura.guest, { playLikes: [p.marc.guest.id], queueLikes: 2 });
  p.wait(10);                                       // 35 s contando desde la última vez que se miró
  await p.stop();

  const bye = await p.goodbye(p.laura);
  assert.equal(bye.songs, 1);
  assert.deepEqual(bye.mine, { songs: 1, pending: 0, likes: 1, votes: 2, best: { name: 'La última', likes: 1, votes: 2 } });
  assert.equal(bye.songOfNight.name, 'La última');
  assert.equal(bye.dj.name, 'Laura');
  assert.equal((await p.goodbye(p.marc)).mine.songs, 0);

  const [{ id }] = p.ctx.library.listParties();
  const { summary, history } = await p.call('GET', 'admin/history/' + id);
  assert.deepEqual([summary.songs, summary.requested, summary.playLikes], [1, 1, 1]);
  assert.deepEqual(history.map((h) => [h.name, h.addedBy, h.playedAt]), [['La última', 'Laura', p.now()]]);
  assert.equal((await p.call('POST', 'admin/playlist/preview', { partyId: id })).count, 1);
});

test('la que acaba de empezar no cuenta, ni la que no es de la fiesta', async (t) => {
  const p = await personal(t);
  p.play(5, p.laura.guest);
  p.wait(20);
  await p.stop();
  assert.equal((await p.goodbye(p.laura)).songs, 0);

  await p.start();
  p.wait(3 * 3600);                                 // la gente se fue hace rato y el anfitrión escucha su música
  p.play(60, null);
  await p.stop();
  assert.equal(p.store.state.history.length, 0);
});

test('no se cuenta dos veces, aunque siga sonando o empiece otra fiesta', async (t) => {
  const p = await personal(t);
  p.play(60, p.laura.guest, { playLikes: [p.marc.guest.id], queueLikes: 2, addedAt: 1 });
  await p.stop();
  p.engine.finishTrack(p.store.state.nowPlaying);   // termina con la fiesta ya cerrada
  assert.equal(p.store.state.history.length, 1);

  await p.start('Otra');
  p.party.join({ pin: p.store.state.party.pin, name: 'Nuria' });
  assert.equal(p.store.state.nowPlaying.fromQueue, null);
  p.engine.finishTrack(p.store.state.nowPlaying);   // y también suena un rato en la fiesta siguiente
  const [h] = p.store.state.history;
  assert.deepEqual([h.addedBy, h.playLikes, h.queueLikes, h.addedAt], [null, 0, 0, null]);
  assert.equal(p.ctx.library.data.parties[0].history.length, 1);
  assert.equal(p.ctx.library.data.parties[0].history[0].addedBy.name, 'Laura');
});

test('en público también cuenta, y si la fiesta caduca queda con la hora en que acabó', async (t) => {
  const s = await setup(t);
  const h = await s.host();
  const live = s.tenant(h.code);
  const songs = () => live.ctx.library.data.parties[0].history.map((x) => [x.name, x.addedBy.name]);

  for (const expires of [false, true]) {
    const { party } = (await h.admin('party/start', { name: PARTY })).json();
    await join(s, party.code);
    const [guest] = Object.values(live.store.state.guests);
    const at = live.party.now();
    live.store.state.nowPlaying = playing(at, 60, guest);
    if (expires) await s.later(12.1);
    else await h.admin('party/stop', {});
    assert.deepEqual(songs(), [['La última', GUEST]]);
    const [saved] = live.ctx.library.data.parties;
    assert.deepEqual([saved.endedAt, saved.history[0].playedAt], [at, at]);
  }
});
