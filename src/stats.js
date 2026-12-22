import path from 'node:path';
import { readJsonSafe, writeJsonAtomic } from './store.js';

const KINDS = ['parties', 'guests', 'songs'];

/**
 * Uso del modo público: tres números por día y nada más (data/stats.json).
 * Aquí no entra ningún dato de nadie: ni IP, ni nombres, ni canciones, ni códigos, ni identificadores.
 */
export class Stats {
  constructor(dir, { now = Date.now, debounceMs = 1000, onError = () => {} } = {}) {
    this.file = path.join(dir, 'stats.json');
    this.now = now; this.debounceMs = debounceMs; this.onError = onError; this.timer = null;
    this.days = {};
    for (const [day, saved] of Object.entries(readJsonSafe(this.file, now)?.days || {})) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) continue;
      this.days[day] = Object.fromEntries(KINDS.map((k) => [k, Number.isSafeInteger(saved?.[k]) && saved[k] > 0 ? saved[k] : 0]));
    }
  }
  /** Fecha AAAA-MM-DD en la zona horaria del servidor (TZ). */
  today() { return new Date(this.now()).toLocaleDateString('sv-SE'); }
  add(kind) {
    const day = this.days[this.today()] ??= Object.fromEntries(KINDS.map((k) => [k, 0]));
    day[kind] += 1;
    if (this.timer) return;
    this.timer = setTimeout(() => this.flush(), this.debounceMs);
    this.timer.unref?.();
  }
  /** Un fallo al guardar se avisa, pero nunca impide entrar en una fiesta ni pedir una canción. */
  flush() {
    if (!this.timer) return;
    clearTimeout(this.timer); this.timer = null;
    try { writeJsonAtomic(this.file, { days: this.days }, 0o600); } catch (e) { this.onError(e); }
  }
}
