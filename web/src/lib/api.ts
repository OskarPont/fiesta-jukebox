// API, reloj del servidor y tiempo real. La raíz sale de <meta name="fiesta-base"> (vale con cualquier BASE_PATH).
import { useEffect, useRef, useState } from 'react';

const meta = document.querySelector<HTMLMetaElement>('meta[name="fiesta-base"]')?.content ?? './';
export const BASE = new URL(meta, document.baseURI).pathname;
export const API = `${BASE}api/`;

export class ApiError extends Error {
  status: number; code?: string;
  constructor(status: number, code: string | undefined, message: string) { super(message); this.status = status; this.code = code; }
}

export async function api<T = any>(path: string, method: 'GET' | 'POST' | 'PUT' | 'DELETE' = 'GET', body?: unknown): Promise<T> {
  const send = method === 'POST' || method === 'PUT';
  let res: Response;
  try {
    res = await fetch(API + path, { method, credentials: 'same-origin', headers: send ? { 'Content-Type': 'application/json' } : {}, body: send ? JSON.stringify(body ?? {}) : undefined });
  } catch { throw new ApiError(0, 'network', 'Sin conexión. Revisa tu internet.'); }
  let data: any = null;
  try { data = await res.json(); } catch { /* sin cuerpo */ }
  if (!res.ok) throw new ApiError(res.status, data?.error, data?.message || 'Algo ha fallado. Prueba otra vez.');
  return data;
}

let offset = 0;
export const serverTime = () => Date.now() + offset;
export function liveProgress(np: any, scale = 1) {
  if (!np) return 0;
  return np.isPlaying ? Math.min(np.durationMs, np.progressMs + (serverTime() - np.at) * scale) : np.progressMs;
}

export interface ServerToast { text: string; kind: string; by?: string }
interface LiveOpts {
  path?: string; enabled: boolean; probe: () => Promise<unknown>;
  onToast?: (t: ServerToast) => void; onKicked?: () => void; onUnauthorized?: () => void;
}

/** Estado en vivo por SSE, con reconexión. */
export function useLive({ path = 'events', enabled, ...cbs }: LiveOpts) {
  const [state, setState] = useState<any>(null);
  const [online, setOnline] = useState(true);
  const ref = useRef(cbs);
  ref.current = cbs;
  useEffect(() => {
    if (!enabled) { setState(null); return; }
    let es: EventSource | null = null; let backoff = 1000; let fails = 0; let timer: any; let closed = false; let hiddenAt = 0;
    const open = () => {
      if (closed) return;
      clearTimeout(timer); es?.close();
      es = new EventSource(API + path);
      es.addEventListener('state', (e) => {
        backoff = 1000; fails = 0; setOnline(true);
        const s = JSON.parse((e as MessageEvent).data);
        offset = s.serverNow - Date.now();
        setState(s);
      });
      es.addEventListener('toast', (e) => ref.current.onToast?.(JSON.parse((e as MessageEvent).data)));
      es.addEventListener('kicked', () => { closed = true; es?.close(); ref.current.onKicked?.(); });
      es.onerror = async () => {
        es?.close();
        if (closed) return;
        fails++; setOnline(false);
        if (fails >= 2) {
          try { await ref.current.probe(); } catch (e) {
            if (e instanceof ApiError && (e.status === 401 || e.status === 403)) { closed = true; ref.current.onUnauthorized?.(); return; }
          }
        }
        if (closed) return;
        timer = setTimeout(open, backoff); backoff = Math.min(10000, Math.round(backoff * 1.7));
      };
    };
    const vis = () => {
      if (document.hidden) { hiddenAt = Date.now(); return; }
      if (!closed && (es?.readyState !== 1 || Date.now() - hiddenAt > 15000)) { backoff = 1000; open(); }
    };
    const net = () => { backoff = 1000; open(); };
    document.addEventListener('visibilitychange', vis); window.addEventListener('online', net);
    open();
    return () => { closed = true; clearTimeout(timer); es?.close(); document.removeEventListener('visibilitychange', vis); window.removeEventListener('online', net); };
  }, [enabled, path]);
  return { state, setState, online };
}

/** Repinta cada `ms` (cuentas atrás y progreso). */
export function useTick(ms = 250) {
  const [, set] = useState(0);
  useEffect(() => { const t = setInterval(() => { if (!document.hidden) set((n) => n + 1); }, ms); return () => clearInterval(t); }, [ms]);
}

export const store = {
  get(k: string) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k: string, v: string) { try { localStorage.setItem(k, v); } catch { /* sin almacenamiento */ } },
};
export const fmtTime = (ms: number) => { const t = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
export const fmtAgo = (ts: number) => { const m = Math.round((serverTime() - ts) / 60000); return m < 1 ? 'ahora' : m < 60 ? `hace ${m} min` : `hace ${Math.floor(m / 60)} h`; };
export const artists = (a?: string[]) => (a || []).join(', ');
export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
export const likesVotes = (l: number, v: number) => `${plural(l, 'like', 'likes')} · ${plural(v, 'voto', 'votos')}`;
export async function copyText(t: string) {
  if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(t);
  const a = document.createElement('textarea'); a.value = t; document.body.append(a); a.select(); document.execCommand('copy'); a.remove();
}
