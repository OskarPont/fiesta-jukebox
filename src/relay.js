import { randomUUID } from 'node:crypto';
import { Spotify, SpotifyError } from './spotify.js';

const offline = () => new SpotifyError({ kind: 'host_offline' });

export class RelayHub {
  constructor(timeoutMs = 12000) {
    this.timeoutMs = timeoutMs;
    this.channels = new Set();
    this.pending = new Map();
  }

  attach(send, close = () => {}) {
    const channel = { send, close };
    this.channels.add(channel);
    return () => {
      if (!this.channels.delete(channel)) return;
      for (const p of this.pending.values()) if (p.channel === channel) p.fail();
      close();
    };
  }

  close() {
    for (const channel of [...this.channels]) channel.close();
    this.channels.clear();
    for (const p of this.pending.values()) p.fail();
  }

  async request({ method, url, body }) {
    const target = new URL(url);
    if (target.origin !== 'https://api.spotify.com' || !target.pathname.startsWith('/v1/') || target.username || target.password) {
      throw new SpotifyError({ kind: 'bad_request' });
    }
    const channel = [...this.channels].at(-1);
    if (!channel) throw offline();
    const id = randomUUID();
    return new Promise((resolve, reject) => {
      const fail = () => { clearTimeout(timer); this.pending.delete(id); reject(offline()); };
      const timer = setTimeout(fail, this.timeoutMs);
      this.pending.set(id, { channel, fail, finish: res => {
        clearTimeout(timer); this.pending.delete(id); resolve(res);
      } });
      try { channel.send({ id, method, url, body }); } catch { fail(); }
    });
  }

  answer(id, { status, retryAfter, body = '' }) {
    const p = this.pending.get(id);
    if (!p) return false;
    p.finish({ status, ok: status >= 200 && status < 300,
      headers: { get: key => key.toLowerCase() === 'retry-after' ? retryAfter ?? null : null },
      text: async () => body });
    return true;
  }
}

export class RelaySpotify extends Spotify {
  constructor({ relay, ...options }) {
    super({ ...options, http: (url, init) => relay.request({ url, ...init }) });
    this.relay = relay;
  }
  get configured() { return true; }
  get connected() { return this.relay.channels.size > 0; }
  get tokens() { return null; }
  get creds() { return null; }
  async ensureToken() {}
  async refresh() { throw new SpotifyError({ status: 401, kind: 'disconnected' }); }
  _once(method, path, { query, body }) {
    return this.http(this._url(path, query), { method, body: JSON.stringify(body) });
  }
}
