import fs from 'node:fs';
import path from 'node:path';
import { readJsonSafe, writeJsonAtomic } from './store.js';

export const PARTIES_MAX = 40;
export const NAMES_DAYS = 90;

export const likesOf = (h, type = 'total') =>
  type === 'play' ? (h.playLikes || 0) : type === 'queue' ? (h.queueLikes || 0) : (h.playLikes || 0) + (h.queueLikes || 0);

/** La misma canción sin decir quién la pidió. Sigue constando que la pidió alguien. */
export const anonymous = (h) => (h.addedBy ? { ...h, addedBy: {} } : h);

/**
 * Biblioteca persistente entre fiestas (data/library.json):
 * - parties: fiestas archivadas con su historial
 * Los datos antiguos de clasicos (tracks, classics) se descartan al cargar (#36).
 */
export class Library {
  constructor(dir, { now = Date.now, debounceMs = 1000 } = {}) {
    this.file = path.join(dir, 'library.json');
    this.now = now; this.debounceMs = debounceMs; this.timer = null;
    this.data = { parties: [] };
    this.cards = new WeakMap();
    fs.mkdirSync(dir, { recursive: true });
  }

  load() {
    const d = readJsonSafe(this.file, this.now);
    if (d) {
      if (Array.isArray(d.parties)) this.data.parties = d.parties;
      // se tolera y se tira lo que dejaron los clasicos; se reescribe el fichero ya limpio
      if (d.tracks !== undefined || d.classics !== undefined) this.save();
    }
    return this;
  }
  save() {
    if (this.timer) return;
    this.timer = setTimeout(() => { this.timer = null; this.flush(); }, this.debounceMs);
    this.timer.unref?.();
  }
  flush({ strict = false } = {}) {
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    try { writeJsonAtomic(this.file, this.data); } catch (e) { if (strict) throw e; console.error('[library] no se pudo guardar', e.message); }
  }

  // ---------- fiestas ----------
  archiveParty(party, history, extra = {}) {
    if (!party?.id) return;
    const entry = {
      id: party.id, name: party.name, startedAt: party.startedAt, endedAt: party.endedAt || this.now(),
      joined: party.joined || 0, ...extra,
      history: history.filter((h) => h.partyId === party.id || (!h.partyId && h.playedAt >= party.startedAt && (!party.endedAt || h.playedAt <= party.endedAt))).map((h) => ({ ...h })),
    };
    const i = this.data.parties.findIndex((p) => p.id === party.id);
    if (i >= 0) this.data.parties[i] = entry; else this.data.parties.unshift(entry);
    this.data.parties.sort((a, b) => b.startedAt - a.startedAt);
    if (this.data.parties.length > PARTIES_MAX) this.data.parties.length = PARTIES_MAX;
    this.save();
  }
  /** Olvida quién pidió cada canción en las fiestas que acabaron antes de `before`. */
  forgetGuests(before) {
    for (const p of this.data.parties) {
      if (!(p.endedAt < before) || !p.history.some((h) => h.addedBy?.id)) continue;
      p.history = p.history.map(anonymous);
      this.save();
    }
  }
  getParty(id) { return this.data.parties.find((p) => p.id === id) || null; }
  listParties() {
    return this.data.parties.map((p, i) => {
      const card = { id: p.id, name: p.name, startedAt: p.startedAt, endedAt: p.endedAt, songs: p.history.length };
      if (i >= 12) return { ...card, songOfNight: null, likes: null };
      // Al volver a archivar una fiesta cambia el objeto. Entre estados del panel basta con reutilizar su resumen.
      if (!this.cards.has(p)) {
        const { songOfNight, playLikes: likes } = summarize(p.history, p);
        this.cards.set(p, { songOfNight: songOfNight && { name: songOfNight.name, image: songOfNight.image ?? null }, likes });
      }
      return { ...card, ...this.cards.get(p) };
    });
  }
}

// ---------- resumen y playlists (funciones puras) ----------

/** Resumen de una fiesta a partir de su historial. */
export function summarize(history, { name = null, startedAt = null, endedAt = null, joined = 0 } = {}) {
  const songs = history.length;
  let queueLikes = 0; let playLikes = 0;
  const djs = new Map();
  for (const h of history) {
    queueLikes += h.queueLikes || 0; playLikes += h.playLikes || 0;
    if (h.addedBy?.id) {
      const d = djs.get(h.addedBy.id) || { name: h.addedBy.name, songs: 0, likes: 0, votes: 0 };
      d.songs += 1; d.likes += h.playLikes || 0; d.votes += h.queueLikes || 0; d.name = h.addedBy.name;
      djs.set(h.addedBy.id, d);
    }
  }
  const pick = (h) => ({
    trackId: h.trackId, name: h.name, artists: h.artists, image: h.image,
    addedBy: h.addedBy?.name || null, queueLikes: h.queueLikes || 0, playLikes: h.playLikes || 0, likes: likesOf(h),
  });
  // like (sonando) pesa mas que voto (en cola); a igualdad, la que sono antes
  const ranked = [...history].filter((h) => likesOf(h) > 0)
    .sort((a, b) => (b.playLikes || 0) - (a.playLikes || 0) || (b.queueLikes || 0) - (a.queueLikes || 0) || a.playedAt - b.playedAt);
  const bestDj = [...djs.values()].filter((d) => d.likes + d.votes > 0)
    .sort((a, b) => b.likes - a.likes || b.votes - a.votes || b.songs - a.songs)
    .map(({ name, likes, votes, songs }) => ({ name, likes, votes, songs }))[0] || null;
  return {
    name, startedAt, endedAt, joined,
    songs, requested: history.filter((h) => h.addedBy).length,
    queueLikes, playLikes, likes: queueLikes + playLikes,
    songOfNight: ranked[0] ? pick(ranked[0]) : null,
    top: ranked.slice(0, 5).map(pick),
    bestDj,
    forgotten: history.some((h) => h.addedBy && !h.addedBy.id),
  };
}

/**
 * Elige y ordena canciones para una playlist.
 * opts: { minLikes, likeType: total|play|queue, order: likes_desc|likes_asc|played_asc|played_desc|added_asc|added_desc, includeFiller, trackIds }
 */
export function selectForPlaylist(history, opts = {}) {
  const likeType = ['total', 'play', 'queue'].includes(opts.likeType) ? opts.likeType : 'total';
  const minLikes = Math.max(0, Math.min(1000, Number(opts.minLikes) || 0));
  const trackIds = opts.trackIds ? new Set(opts.trackIds) : null;
  const includeFiller = opts.includeFiller !== false;
  // juntar repeticiones de la misma cancion (suma de likes, primera vez que sono / se pidio)
  const byId = new Map();
  for (const h of history) {
    if (!h.uri || (trackIds && !trackIds.has(h.trackId))) continue;
    if (!includeFiller && !h.addedBy) continue;
    const cur = byId.get(h.trackId);
    if (!cur) byId.set(h.trackId, { ...h, queueLikes: h.queueLikes || 0, playLikes: h.playLikes || 0, addedAt: h.addedAt || h.playedAt });
    else {
      cur.queueLikes += h.queueLikes || 0; cur.playLikes += h.playLikes || 0;
      cur.playedAt = Math.min(cur.playedAt, h.playedAt);
      cur.addedAt = Math.min(cur.addedAt, h.addedAt || h.playedAt);
    }
  }
  let list = [...byId.values()].filter((h) => likesOf(h, likeType) >= minLikes);
  const L = (h) => likesOf(h, likeType);
  const sorters = {
    likes_desc: (a, b) => L(b) - L(a) || a.playedAt - b.playedAt,
    likes_asc: (a, b) => L(a) - L(b) || a.playedAt - b.playedAt,
    played_asc: (a, b) => a.playedAt - b.playedAt,
    played_desc: (a, b) => b.playedAt - a.playedAt,
    added_asc: (a, b) => a.addedAt - b.addedAt,
    added_desc: (a, b) => b.addedAt - a.addedAt,
  };
  list.sort(sorters[opts.order] || sorters.played_asc);
  return list;
}
