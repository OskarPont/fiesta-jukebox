import { useEffect, useSyncExternalStore } from 'react';
import { API, BASE } from './api';
import { t } from './i18n';
import { issues, registrationKey, registrationRequired, tokenIssue, wizardStepKey, type Issue } from './spotify-setup';
import { store } from './store';

const key = 'fiesta.spotify:' + BASE;
export const clientKey = key + '.clientId';
const sessionKey = 'fiesta.spotify.pkce';
const spotifyApi = 'https://api.spotify.com/v1';
const spotifyToken = 'https://accounts.spotify.com/api/token';

interface Tokens {
  clientId: string; accessToken: string; refreshToken: string; expiresAt: number; userName: string; product: string;
}
export interface RelayConfig {
  mode: string; accounts?: boolean; clientId?: string; mock: boolean; redirectUri: string; scopes: string; apiBase: string; tokenUrl: string;
}
interface Rpc { method: string; url: string; body?: string }
interface Endpoints { mock: boolean; apiBase: string; tokenUrl: string }

function endpoints(mock: boolean, api: string): Endpoints {
  return { mock, apiBase: mock ? api + '_mock/spotify/v1' : spotifyApi,
    tokenUrl: mock ? api + '_mock/spotify/token' : spotifyToken };
}
function read(): Tokens | null {
  try {
    const value = JSON.parse(store.get(key) || 'null');
    return value?.accessToken && value.refreshToken ? value : null;
  } catch { return null; }
}
function save(value: Tokens | null, storageKey = key) {
  try {
    if (value) localStorage.setItem(storageKey, JSON.stringify(value));
    else localStorage.removeItem(storageKey);
  } catch { throw new Error(t('admin.spotifyConnectionFailed')); }
  window.dispatchEvent(new Event('fiesta-spotify'));
}
export const disconnect = () => save(null);
function subscribe(cb: () => void) {
  window.addEventListener('storage', cb); window.addEventListener('fiesta-spotify', cb);
  return () => { window.removeEventListener('storage', cb); window.removeEventListener('fiesta-spotify', cb); };
}
export function useAccount(enabled = true) {
  const raw = useSyncExternalStore(subscribe, () => enabled ? store.get(key) : null);
  try { return JSON.parse(raw || 'null') as Tokens | null; } catch { return null; }
}

const base64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
const random = (length: number) => base64url(crypto.getRandomValues(new Uint8Array(length)));

export async function connect(sp: RelayConfig, clientId: string) {
  const verifier = random(48), state = random(24);
  const challenge = base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
  sessionStorage.setItem(sessionKey, JSON.stringify({ verifier, state, clientId, returnTo: new URL(BASE + 'admin/', location.origin).href, mock: sp.mock }));
  const url = new URL(sp.mock ? sp.redirectUri : 'https://accounts.spotify.com/authorize');
  url.search = new URLSearchParams(sp.mock ? { code: 'mock-code', state } : {
    client_id: clientId, response_type: 'code', redirect_uri: sp.redirectUri, scope: sp.scopes,
    code_challenge_method: 'S256', code_challenge: challenge, state,
  }).toString();
  location.assign(url);
}

class TokenError extends Error {
  constructor(code: string, readonly description?: string) { super(code); }
}
export class ConnectionError extends Error {
  constructor(readonly issue: Issue) { super(t(issues[issue].message)); }
}

async function tokenRequest(ep: Endpoints, params: Record<string, string>) {
  // En la demo el adaptador simula las credenciales; jamás se le envían las del navegador.
  const body = new URLSearchParams(params);
  if (ep.mock) { body.delete('refresh_token'); body.delete('client_id'); body.delete('code_verifier'); }
  const res = await fetch(ep.tokenUrl, { method: 'POST', redirect: 'error', credentials: ep.mock ? 'same-origin' : 'omit', body });
  const result = await res.json();
  if (!res.ok || !result.access_token) throw new TokenError(result.error || 'token', result.error_description);
  return result;
}
function spotifyFetch(ep: Endpoints, url: string, method: string, access: string, body?: string) {
  return fetch(url, { method, redirect: 'error', credentials: ep.mock ? 'same-origin' : 'omit', headers: {
    ...(!ep.mock && { Authorization: 'Bearer ' + access }), ...(body !== undefined && { 'Content-Type': 'application/json' }),
  }, body });
}

export async function finishConnect(base: string, back: (url: string) => void) {
  const flow = JSON.parse(sessionStorage.getItem(sessionKey) || 'null');
  sessionStorage.removeItem(sessionKey);
  const q = new URLSearchParams(location.search);
  history.replaceState(null, '', location.pathname);
  const dest = new URL(flow?.returnTo || '/', location.origin);
  const parties = base + (dest.pathname.startsWith(base + 'w/') ? 'w/' : 'p/');
  if (dest.origin !== location.origin || !dest.pathname.startsWith(parties) ||
      !/^[a-z2-9]{6}\/admin\/$/.test(dest.pathname.slice(parties.length))) throw new Error(t('admin.authorisationFailedTryAgain'));
  function failed(issue: Issue): never {
    dest.search = new URLSearchParams({ spotifyStep: String(issues[issue].step), spotifyError: issue }).toString();
    back(dest.href);
    throw new ConnectionError(issue);
  }
  if (!flow?.state || flow.state !== q.get('state')) failed('generic');
  if (q.get('error') === 'access_denied') failed('cancelled');
  const code = q.get('code');
  if (!code) return failed('generic');
  const ep = endpoints(flow.mock, new URL('../api/', dest).pathname);
  try {
    const result = await tokenRequest(ep, { grant_type: 'authorization_code', code, client_id: flow.clientId,
      code_verifier: flow.verifier, redirect_uri: location.origin + location.pathname });
    const res = await spotifyFetch(ep, ep.apiBase + '/me', 'GET', result.access_token);
    if (!res.ok) {
      if (registrationRequired(res.status, await res.text())) throw new ConnectionError('registration');
      throw new Error();
    }
    if (!result.refresh_token) throw new Error();
    const me = await res.json();
    save({ clientId: flow.clientId, accessToken: result.access_token, refreshToken: result.refresh_token,
      expiresAt: Date.now() + result.expires_in * 1000, userName: me.display_name || me.id, product: me.product }, 'fiesta.spotify:' + new URL('../',dest).pathname);
    store.set(registrationKey, '');
    location.replace(dest.href);
  } catch (e) {
    if (e instanceof ConnectionError) failed(e.issue);
    if (e instanceof TokenError) failed(tokenIssue(e.message, e.description));
    failed('generic');
  }
}

const paths: Record<string, RegExp> = {
  GET: /^\/(?:me(?:\/player(?:\/(?:queue|devices))?)?|search)$/,
  PUT: /^\/me\/player(?:\/(?:play|pause|volume))?$/,
  POST: /^\/(?:me\/(?:player\/(?:next|queue)|playlists)|users\/[\w.-]+\/playlists|playlists\/[\w-]+\/(?:items|tracks))$/,
};

class Revoked extends Error {
  constructor(readonly access: string) { super('invalid_grant'); }
}

async function refresh(ep: Endpoints, previous: Tokens) {
  return navigator.locks.request(key, async () => {
    const current = read();
    if (!current || current.accessToken !== previous.accessToken) return current;
    try {
      const r = await tokenRequest(ep, { grant_type: 'refresh_token', refresh_token: current.refreshToken, client_id: current.clientId });
      if (read()?.accessToken !== current.accessToken) return read();
      const next = { ...current, accessToken: r.access_token, refreshToken: r.refresh_token || current.refreshToken,
        expiresAt: Date.now() + r.expires_in * 1000 };
      save(next);
      return next;
    } catch (e) {
      if (!(e instanceof Error && e.message === 'invalid_grant')) throw e;
      throw new Revoked(current.accessToken);
    }
  });
}

async function handleRpc(ep: Endpoints, rpc: Rpc) {
  let target: URL | undefined;
  try { target = new URL(rpc.url); } catch { /* se rechaza abajo */ }
  const base = new URL(ep.apiBase, location.origin);
  const prefix = target?.origin === base.origin ? base.pathname : '/v1';
  const allowedOrigin = target?.origin === 'https://api.spotify.com' || (ep.mock && target?.origin === base.origin);
  if (!target || !allowedOrigin || target.username || target.password || target.hash || !target.pathname.startsWith(prefix + '/') ||
      !Object.hasOwn(paths, rpc.method) || !paths[rpc.method].test(target.pathname.slice(prefix.length))) {
    console.warn('blocked by fiesta relay', rpc.method);
    return { status: 403, body: '{"error":{"message":"blocked by fiesta relay"}}' };
  }
  const url = ep.apiBase + target.pathname.slice(prefix.length) + target.search;
  let tokens = read();
  if (tokens && tokens.expiresAt < Date.now() + 60000) tokens = await refresh(ep, tokens);
  if (!tokens) return { status: 401 };
  const send = (access: string) => spotifyFetch(ep, url, rpc.method, access, rpc.body);
  let res = await send(tokens.accessToken);
  if (res.status === 401) {
    tokens = await refresh(ep, tokens);
    if (!tokens) return { status: 401 };
    res = await send(tokens.accessToken);
  }
  const body = await res.text();
  if (registrationRequired(res.status, body) && read()?.accessToken === tokens.accessToken) {
    store.set(registrationKey, '1');
    store.set(wizardStepKey, '4');
    disconnect();
  }
  if (new TextEncoder().encode(body).length > 200 * 1024) return { status: 502 };
  return { status: res.status, retryAfter: res.headers.get('retry-after') ?? undefined, body };
}

export function useRelay(sp?: RelayConfig) {
  const account = useAccount(sp?.mode === 'relay');
  const mock = !!sp?.mock;
  const expected = endpoints(mock, API);
  const enabled = sp?.mode === 'relay' && !!account?.refreshToken &&
    sp.apiBase === expected.apiBase && sp.tokenUrl === expected.tokenUrl;
  useEffect(() => {
    if (!enabled) return;
    const ep = endpoints(mock, API);
    const es = new EventSource(API + 'admin/relay');
    // A reply belongs to this page's relay channel. Discard in-flight work on navigation.
    let replies = new AbortController();
    const cancelReplies = () => {
      replies.abort();
      replies = new AbortController();
    };
    window.addEventListener('beforeunload', cancelReplies);
    window.addEventListener('pagehide', cancelReplies);
    const rpc = (request: Rpc) => handleRpc(ep, request);
    es.addEventListener('rpc', async e => {
      const { signal } = replies;
      const data = JSON.parse(e.data);
      if (typeof data.id !== 'string' || !/^[a-f0-9-]{36}$/.test(data.id)) return;
      let revoked: Revoked | undefined;
      const result = await rpc(data).catch(error => {
        if (error instanceof Revoked) { revoked = error; return { status: 401 }; }
        return { status: 502 };
      });
      if (signal.aborted || es.readyState !== EventSource.OPEN) return;
      try { await fetch(API + 'admin/relay/' + data.id, { signal, method: 'POST', redirect: 'error',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(result) }); } catch { /* canal caducado */ }
      if (revoked && read()?.accessToken === revoked.access) disconnect();
    });
    const debug = window as Window & { fiestaMockRpc?: typeof rpc };
    if (mock) debug.fiestaMockRpc = rpc;
    return () => {
      window.removeEventListener('beforeunload', cancelReplies);
      window.removeEventListener('pagehide', cancelReplies);
      es.close();
      replies.abort();
      delete debug.fiestaMockRpc;
    };
  }, [enabled, mock]);
}
