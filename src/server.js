import { reqLang, tr } from './i18n.js';
import { isIphone } from './engine.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Fastify from 'fastify';
import fastifyStatic from '@fastify/static';
import fastifyCookie from '@fastify/cookie';
import QRCode from 'qrcode';

import { config, assertConfig } from './config.js';
import { DEFAULT_SETTINGS, defaultPresets } from './presets.js';
import { Store } from './store.js';
import { Library, NAMES_DAYS, selectForPlaylist, summarize } from './library.js';
import { Party, PartyError, validateSettings } from './party.js';
import { Spotify, SpotifyError, friendlyError } from './spotify.js';
import { RelayHub, RelaySpotify } from './relay.js';
import { createMock } from './spotify-mock.js';
import { Engine } from './engine.js';
import { Hub, openStream, securityHeaders, invitationUrl, buildCommon, adminHist } from './sse.js';
import {
  ADMIN_COOKIE, GUEST_COOKIE, GUEST_TTL_S, makeAdminCookie, verifyAdminCookie,
  createLimiters, cookieOpts, originAllowed,
} from './auth.js';
import { normQuery, LRU, logSerializers, randId, randToken, safeEqual } from './util.js';

export async function createApp(cfg = config, { logger = false, newPin, relay = false, accounts, code, newEventCode, count = () => {}, room = () => true, now = Date.now, logStream } = {}) {
  const store = new Store(cfg.DATA_DIR).load({ spotify: !relay });
  const party = new Party({ newPin, now, state: store.state, onDirty: () => store.save() });
  const library = new Library(cfg.DATA_DIR, { now }).load();
  const limiters = createLimiters();
  const searchCache = new LRU(300, 10 * 60 * 1000);

  let mock = null;
  let http;
  if (cfg.MOCK) { mock = createMock({ speed: cfg.MOCK_SPEED }); http = mock.http; }
  const relayHub = relay ? new RelayHub() : null;
  const spotify = relay ? new RelaySpotify({ config: cfg, relay: relayHub })
    : new Spotify({ store, config: cfg, http, mock: cfg.MOCK, log: (...a) => app.log.warn(a.join(' ')) });

  const ctx = { store, party, spotify, config: cfg, engine: null, library };
  const hub = new Hub({ ctx, hbMs: cfg.HB_MS });
  const engine = new Engine({
    store, party, spotify, now,
    onChange: (force) => hub.changed(force),
    toast: (...args) => hub.toast(...args),
    hasClients: () => hub.hasClients(),
    getScale: () => (mock ? mock.ctl.state.speed : 1),
    feedLeadMs: cfg.FEED_LEAD_MS,
    log: (...a) => app.log.info(a.join(' ')),
  });
  ctx.engine = engine;
  const s = store.state;

  const app = Fastify({
    logger: logger ? { level: process.env.LOG_LEVEL || 'warn', serializers: logSerializers, stream: logStream } : false,
    // Solo se confia en X-Forwarded-For si viene de un proxy de la lista (por defecto, redes privadas):
    // con `true` cualquiera podria falsear su IP y saltarse los limites de PIN y de login.
    trustProxy: cfg.TRUST_PROXY,
    bodyLimit: 16 * 1024,
  });
  await app.register(fastifyCookie);

  app.addContentTypeParser('application/json', { parseAs: 'string' }, (req, body, done) => {
    if (!body || !body.trim()) return done(null, {});
    try { done(null, JSON.parse(body)); } catch { const e = new Error('JSON no válido'); e.statusCode = 400; done(e); }
  });

  const API = `${cfg.BASE_PATH}/api`;
  const secHeaders = securityHeaders(relay);

  app.addHook('onRequest', async (req, reply) => {
    for (const [k, v] of Object.entries(secHeaders)) reply.header(k, v);
    if (req.url.startsWith(API)) reply.header('Cache-Control', 'no-store');
    const m = req.method;
    if (m === 'POST' || m === 'PUT' || m === 'DELETE') {
      if (!originAllowed(cfg, req.headers.origin)) {
        return reply.code(403).send({ error: 'bad_origin', message: tr(reqLang(req), 'err.badOrigin') });
      }
      const mockRequest = relay && cfg.MOCK && req.url.startsWith(API + '/_mock/spotify/');
      if (!mockRequest && m !== 'DELETE' && !/^application\/json/i.test(req.headers['content-type'] || '')) {
        return reply.code(415).send({ error: 'bad_content_type', message: tr(reqLang(req), 'err.jsonExpected') });
      }
    }
  });

  app.setErrorHandler((err, req, reply) => {
    if (err instanceof PartyError) {
      return reply.code(err.status).send({ error: err.code, message: tr(reqLang(req), err.key, err.vars), ...err.data });
    }
    if (err instanceof SpotifyError) {
      const st = err.kind === 'rate_limited' ? 429 : (err.kind === 'premium_required' || err.kind === 'no_volume') ? 403 : 503;
      req.log.warn({ kind: err.kind, status: err.status, msg: err.message }, 'spotify error');
      const body = { error: 'spotify_' + err.kind, message: tr(reqLang(req), friendlyError(err)) };
      if (err.retryAfterMs) body.retryInSec = Math.ceil(err.retryAfterMs / 1000);
      return reply.code(st).send(body);
    }
    if (err.statusCode && err.statusCode < 500) {
      return reply.code(err.statusCode).send({ error: 'bad_request', message: tr(reqLang(req), err.statusCode === 400 ? 'err.badRequest' : 'err.requestFailed') });
    }
    req.log.error(err);
    return reply.code(500).send({ error: 'server_error', message: tr(reqLang(req), 'err.serverError') });
  });

  const fail = (status, error, key, vars) => { throw new PartyError(status, error, key, vars); };
  const isAdmin = (req) => accounts ? !req.raw.invitation && accounts.session(req)?.code === code : verifyAdminCookie(cfg.COOKIE_SECRET, req.cookies[ADMIN_COOKIE]);
  const guestOf = (req) => party.getGuest(req.cookies[GUEST_COOKIE]);
  function needGuest(req) {
    const g = guestOf(req);
    if (!g) {
      if (party.isBanned(req.cookies[GUEST_COOKIE])) fail(403, 'banned', 'err.banned');
      fail(401, 'no_session', 'err.noSession');
    }
    party.touch(g);
    return g;
  }
  function needAdmin(req) { if (!isAdmin(req)) fail(401, accounts ? 'account_required' : 'admin_required', 'err.adminRequired'); }
  function rate(kind, key) {
    if (!limiters[kind].take(key)) fail(429, 'slow_down', 'err.slowDown');
  }
  // En público, cada fiesta y cada cambio de código gastan un código para siempre
  function limitCodes() {
    if (!relay) return;
    if (!limiters.codes.allowed('host')) fail(429, 'too_many', 'public.limit');
    limiters.codes.hit('host');
  }
  const changed = (force = true) => hub.changed(force);

  /** Guarda la fiesta (activa o recien terminada) en la biblioteca. */
  function archiveCurrent() {
    if (!s.party) return;
    const joined = Math.max(s.party.joined || 0, Object.values(s.guests).filter((g) => g.partyId === s.party.id).length);
    library.archiveParty({ ...s.party, joined }, s.history);
    // Mark an account event archived only after the history file is committed.
    if (accounts) library.flush({ strict: true });
    if (!s.party.active) s.party.archived = true;
    store.save();
  }

  /** Termina la fiesta y la pasa al historial. */
  function endParty({ kickAll = true, endedAt } = {}) {
    const joinedNow = s.party ? Object.values(s.guests).filter((g) => g.partyId === s.party.id).length : 0;
    if (accounts && s.party?.code) accounts.retire(s.party.code);
    engine.finishTrack(s.nowPlaying, endedAt);      // antes de cerrar: después ya no se apunta nada
    party.stopParty({ kickAll, endedAt });
    if (s.party) s.party.joined = Math.max(s.party.joined || 0, joinedNow);
    try {
      archiveCurrent();
    } finally {
      changed();
      if (accounts) {
        hub.endEvent();
        store.flush({ strict: true });
      } else if (kickAll) setTimeout(() => hub.drop(() => true), 800);
    }
  }
  /** Aplica los plazos (#103). Solo lo llama el modo público: la instalación personal no caduca. */
  function expire() {
    if (party.idle) endParty({ endedAt: party.lastActivity() });
    const before = now() - NAMES_DAYS * 86400000;
    party.forgetGuests(before);
    library.forgetGuests(before);
  }

  if (accounts && s.party) {
    if (party.active && !s.party.code) {
      delete s.party.pin;
      s.party.code = newEventCode();
    }
    if (party.active && accounts.retired(s.party.code)) party.stopParty();
    if (!party.active && !s.party.archived) {
      try { archiveCurrent(); }
      catch { app.log.warn('Event archive pending. Check data directory permissions.'); }
    }
    store.flush();
  }

  // ================= API =================
  await app.register(async (api) => {
    if (accounts) api.addHook('preHandler', async (req) => {
      const invite = req.raw.invitation;
      if (invite && (!party.active || (invite !== s.party.code &&
          !(s.party.previousCodes?.includes(invite) && guestOf(req))))) fail(410, 'party_ended', 'public.ended');
      if (invite && req.url.startsWith(API + '/_mock/')) fail(404, 'not_found', 'err.notFound');
    });
    api.get('/health', async () => ({ ok: true }));

    api.get('/party', async (req) => ({
      active: party.active, name: s.party?.name || null, needsPin: !accounts,
      farewell: party.active ? null : party.farewellFor(req.cookies[GUEST_COOKIE]),
    }));

    api.post('/join', async (req, reply) => {
      if (accounts && !req.raw.invitation) fail(404, 'no_party', 'public.missing');
      const ip = req.ip;
      if (!limiters.joinAll.allowed(ip) || !limiters.joinFail.allowed(ip)) fail(429, 'too_many', 'err.tooMany');
      limiters.joinAll.hit(ip);
      const { pin, name } = req.body || {};
      try {
        const r = party.join({ invitation: req.raw.invitation, pin: typeof pin === 'string' ? pin : String(pin ?? ''), name, token: req.cookies[GUEST_COOKIE] });
        reply.setCookie(GUEST_COOKIE, r.token, cookieOpts(cfg, { maxAgeS: GUEST_TTL_S, path: accounts ? new URL(cfg.GUEST_ROOT + req.raw.invitation).pathname : undefined }));
        if (r.created) { count('guests'); hub.toast('toast.join', { name: r.guest.name }, 'join'); }
        changed();
        return { guest: { id: r.guest.id, name: r.guest.name } };
      } catch (e) {
        if (e.code === 'bad_pin') limiters.joinFail.hit(ip);
        if (e.code === 'join_blocked') changed();
        throw e;
      }
    });

    api.get('/me', async (req) => {
      const g = needGuest(req);
      return { guest: { id: g.id, name: g.name }, party: { name: s.party.name } };
    });

    api.get('/events', async (req, reply) => {
      // La app de invitados pide ?view=guest: asi el anfitrion puede usarla en el mismo navegador que el panel.
      const asGuest = req.query?.view === 'guest';
      const admin = !asGuest && isAdmin(req);
      if (req.query?.view === 'admin') needAdmin(req);
      const guestToken = req.cookies[GUEST_COOKIE];
      if (!admin && !party.getGuest(guestToken)) fail(401, 'no_session', 'err.noSession');
      hub.add(req, reply, { isAdmin: admin, guestToken: admin ? null : guestToken }, secHeaders);
    });

    // ----- busqueda y cola -----
    api.get('/search', async (req) => {
      const admin = isAdmin(req);
      const g = admin ? null : needGuest(req);
      rate('search', g ? g.id : 'admin');
      const q = normQuery(req.query?.q);
      if (q.length < 2) return { results: [] };
      if (q.length > 100) fail(400, 'bad_query', 'err.queryTooLong');
      if (relay && !spotify.connected) throw new SpotifyError({ kind: 'host_offline' });
      let list = searchCache.get(q);
      if (!list) {
        list = await spotify.search(q);
        searchCache.set(q, list);
      }
      party.rememberTracks(list);
      return {
        results: list.map((t) => ({ ...t, ...party.annotate(t, g) })),
      };
    });

    api.post('/queue', async (req) => {
      const g = needGuest(req);
      rate('action', g.id);
      const item = party.addTrack(g, req.body?.uri);
      count('songs');
      hub.toast('toast.add', { name: g.name, song: item.name }, 'add', g.id);
      changed(); engine.poke();
      const position = party.orderedQueue().findIndex((i) => i.qid === item.qid) + 1;
      return { item: { qid: item.qid, name: item.name }, position };
    });

    api.delete('/queue/:qid', async (req) => {
      const g = needGuest(req);
      rate('action', g.id);
      party.removeTrack(req.params.qid, g);
      changed();
      return { ok: true };
    });

    api.post('/queue/:qid/vote', async (req) => {
      const g = needGuest(req); rate('action', g.id);
      party.vote(g, req.params.qid, true); changed();
      return { ok: true };
    });
    api.delete('/queue/:qid/vote', async (req) => {
      const g = needGuest(req); rate('action', g.id);
      party.vote(g, req.params.qid, false); changed();
      return { ok: true };
    });

    // ----- like a la que suena -----
    api.post('/nowplaying/like', async (req) => {
      const g = needGuest(req); rate('action', g.id);
      const r = party.likeNow(g, true); changed();
      return r;
    });
    api.delete('/nowplaying/like', async (req) => {
      const g = needGuest(req); rate('action', g.id);
      const r = party.likeNow(g, false); changed();
      return r;
    });

    // ----- control -----
    async function direct(g, fn, key, pauseToggle = false) {
      const prev = { own: g.lastControlAt, glob: s.lastGlobalControlAt };
      if (pauseToggle) {
        // pausar/reanudar: solo un antirrebote global corto, sin cooldown por persona
        const wait = s.lastGlobalControlAt + 3000 - Date.now();
        if (wait > 0) fail(429, 'cooldown', 'err.globalCooldown', { s: Math.ceil(wait / 1000) });
      } else party.checkDirectControl(g);
      party.markControl(g);
      try { await fn(); } catch (e) { g.lastControlAt = prev.own; s.lastGlobalControlAt = prev.glob; throw e; }
      hub.toast(key, { name: g.name }, 'control');
      changed();
    }
    api.post('/control/pause', async (req) => {
      const g = needGuest(req); rate('action', g.id);
      if (s.settings.pauseMode === 'admin') fail(403, 'admin_only', 'err.hostPause');
      if (s.player.isIphone) fail(403, 'iphone', 'err.iphonePause');
      await direct(g, () => engine.pause(), 'toast.pause', true);
      return { ok: true };
    });
    api.post('/control/resume', async (req) => {
      const g = needGuest(req); rate('action', g.id);
      if (s.settings.pauseMode === 'admin') fail(403, 'admin_only', 'err.hostResume');
      if (s.player.isIphone) fail(403, 'iphone', 'err.iphonePause');
      await direct(g, () => engine.resume(), 'toast.resume', true);
      return { ok: true };
    });
    api.post('/control/skip', async (req) => {
      const g = needGuest(req); rate('action', g.id);
      const mode = s.settings.skipMode;
      if (mode === 'admin') fail(403, 'admin_only', 'err.hostSkip');
      if (mode === 'direct') {
        await direct(g, () => engine.skip(), 'toast.skip');
        return { skipped: true };
      }
      const r = party.skipVote(g, true);
      if (r.reached) {
        try { await engine.skip(); } catch (e) { if (s.nowPlaying) s.nowPlaying.skipped = false; throw e; }
        hub.toast('toast.voteSkip', {}, 'skip');
        changed();
        return { skipped: true, votes: r.votes, needed: r.needed };
      }
      changed();
      return { skipped: false, votes: r.votes, needed: r.needed, voted: r.voted };
    });
    api.delete('/control/skip', async (req) => {
      const g = needGuest(req); rate('action', g.id);
      const r = party.skipVote(g, false);
      changed();
      return { skipped: false, votes: r.votes, needed: r.needed, voted: r.voted };
    });

    // ================= ADMIN =================
    api.post('/admin/login', async (req, reply) => {
      if (accounts) fail(403, 'admin_required', 'err.adminRequired');
      const ip = req.ip;
      if (!limiters.adminLogin.allowed(ip)) fail(429, 'too_many', 'err.tooMany');
      limiters.adminLogin.hit(ip);
      const key = req.body?.key;
      if (typeof key !== 'string' || !cfg.ADMIN_KEY || !safeEqual(key, cfg.ADMIN_KEY)) fail(403, 'bad_key', 'err.badKey');
      reply.setCookie(ADMIN_COOKIE, makeAdminCookie(cfg.COOKIE_SECRET), cookieOpts(cfg, { maxAgeS: 30 * 24 * 3600 }));
      return { ok: true };
    });
    api.post('/admin/logout', async (req, reply) => {
      if (accounts) {
        needAdmin(req);
        accounts.logout(req, reply);
        return { ok: true };
      }
      reply.clearCookie(ADMIN_COOKIE, cookieOpts(cfg));
      return { ok: true };
    });

    await api.register(async (adm) => {
      adm.addHook('preHandler', async (req) => {
        needAdmin(req);
        // el navegador del anfitrión contesta solo al servidor: eso no es que alguien haga algo
        if (req.method !== 'GET' && !req.url.startsWith(API + '/admin/relay/')) party.hostActed();
      });

      if (relay) {
        adm.get('/relay', async (req, reply) => {
          const res = openStream(reply, secHeaders);
          const heartbeat = setInterval(() => res.write(':hb\n\n'), cfg.HB_MS);
          const detach = relayHub.attach(rpc => res.write(`event: rpc\ndata: ${JSON.stringify(rpc)}\n\n`), () => {
            clearInterval(heartbeat); res.end(); engine.nudge(); changed();
          });
          res.once('close', detach);
          res.once('error', detach);
          engine.nudge(); changed();
        });
        adm.post('/relay/:id', { bodyLimit: 256 * 1024 }, async (req) => {
          const b = req.body;
          if (Object.keys(b || {}).some(key => !['status', 'retryAfter', 'body'].includes(key)) ||
              !Number.isInteger(b?.status) || b.status < 200 || b.status > 599 ||
              (b.body !== undefined && (typeof b.body !== 'string' || Buffer.byteLength(b.body) > 200 * 1024)) ||
              (b.retryAfter !== undefined && (typeof b.retryAfter !== 'string' || !/^\d{1,9}$/.test(b.retryAfter)))) {
            fail(400, 'bad_request', 'err.badRequest');
          }
          if (!relayHub.answer(req.params.id, b)) fail(404, 'not_found', 'err.notFound');
          return { ok: true };
        });
      }

      if (accounts) adm.post('/client-id', async req => {
        const id = req.body?.clientId;
        if (typeof id !== 'string' || (!/^[0-9a-f]{32}$/i.test(id) && !(cfg.MOCK && id === 'mock'))) fail(400, 'bad_request', 'err.badRequest');
        s.clientId = id;
        store.save(); changed();
        return {ok:true};
      });
      adm.get('/status', async (req) => {
        const common = buildCommon(ctx, reqLang(req));
        return { ok: true, ...common.admin, activeGuests: common.activeGuests, skipNeeded: common.skipNeeded, party: s.party, player: s.player, settings: s.settings };
      });

      if (!relay) adm.post('/spotify/credentials', async (req) => {
        const { clientId, clientSecret } = req.body || {};
        const ok = (v) => typeof v === 'string' && /^[A-Za-z0-9]{16,64}$/.test(v.trim());
        if (!ok(clientId) || !ok(clientSecret)) fail(400, 'bad_credentials', 'err.credentials');
        const changedId = store.creds?.clientId !== clientId.trim();
        store.saveCreds({ clientId: clientId.trim(), clientSecret: clientSecret.trim() });
        if (changedId && spotify.connected) spotify.disconnect();
        engine.nudge(100);
        changed();
        return { ok: true };
      });

      if (!relay) adm.post('/spotify/disconnect', async () => {
        spotify.disconnect();
        s.player.status = 'disconnected';
        changed();
        return { ok: true };
      });

      adm.get('/devices', async () => {
        const devices = await spotify.getDevices();
        return { devices: devices.map((d) => ({ id: d.id, name: d.name, type: d.type, active: !!d.is_active, volume: d.volume_percent, isIphone: isIphone(d) })), chosenDeviceId: s.chosenDeviceId };
      });
      adm.post('/device', async (req) => {
        const id = req.body?.deviceId;
        if (typeof id !== 'string' || !id || id.length > 100) fail(400, 'bad_request', 'err.device');
        await engine.selectDevice(id);
        try {
          const d = (await spotify.getDevices()).find((x) => x.id === id);
          if (d) { s.player.isIphone = isIphone(d); s.player.supportsVolume = d.supports_volume !== false; s.player.deviceName = d.name; changed(); }
        } catch { /* no pasa nada */ }
        return { ok: true };
      });

      adm.post('/party/start', async (req) => {
        if (req.body !== undefined && (!req.body || typeof req.body !== 'object' || Array.isArray(req.body) || Object.keys(req.body).some((k) => k !== 'name' && k !== 'settings'))) fail(400, 'bad_request', 'err.partyData');
        const { name, settings } = req.body ?? {};
        if (name !== undefined && typeof name !== 'string') fail(400, 'bad_name', 'err.nameType');
        if (party.active) fail(409, 'already_active', 'err.alreadyActive');
        if (settings !== undefined) validateSettings(settings);
        if (!room()) fail(429, 'full', 'public.full');
        limitCodes();
        if (s.party && !s.party.archived) { archiveCurrent(); }
        const before = accounts && structuredClone(s);
        const eventCode = accounts && newEventCode();
        if (settings !== undefined) party.updateSettings(settings);
        party.startParty(name, reqLang(req), eventCode);
        if (accounts) {
          try { store.flush({ strict: true }); }
          catch (error) {
            Object.assign(s, before);
            store.save();
            throw error;
          }
        }
        count('parties');
        s.showSummary = false;
        searchCache.map?.clear();
        engine.nudge(100);
        changed();
        return { party: s.party };
      });
      adm.post('/party/stop', async (req) => {
        endParty({ kickAll: req.body?.kickAll !== false });
        return { ok: true };
      });
      if (accounts) adm.post('/party/code', async () => {
        if (!party.active) fail(409, 'no_party', 'err.noActiveParty');
        limitCodes();
        const next = newEventCode();
        const previous = s.party.code;
        (s.party.previousCodes ??= []).push(previous);
        s.party.code = next;
        try { store.flush({ strict: true }); }
        catch (error) {
          s.party.code = previous;
          s.party.previousCodes.pop();
          store.save();
          throw error;
        }
        accounts.retire(previous);
        changed();
        return { code: next };
      });
      else adm.post('/party/pin', async (req) => {
        const kickAll = req.body?.kickAll === true;
        const pin = party.regenPin({ kickAll });
        if (kickAll) hub.drop((c) => !party.getGuest(c.guestToken));
        changed();
        return { pin };
      });
      adm.post('/party/rename', async (req) => {
        party.renameParty(req.body?.name); changed();
        return { ok: true };
      });

      adm.put('/settings', async (req) => {
        const r = party.updateSettings(req.body);
        changed(); engine.poke();
        return { settings: r };
      });

      for (const act of ['pause', 'resume', 'skip']) {
        adm.post(`/control/${act}`, async () => {
          await engine[act]();
          hub.toast(act === 'skip' ? 'toast.hostSkip' : act === 'pause' ? 'toast.hostPause' : 'toast.hostResume', {}, 'control');
          changed();
          return { ok: true };
        });
      }
      adm.post('/volume', async (req) => {
        const pct = req.body?.pct;
        if (typeof pct !== 'number' || !(pct >= 0 && pct <= 100)) fail(400, 'bad_request', 'err.volume');
        await engine.setVolume(pct);
        return { ok: true };
      });

      adm.post('/queue/:qid/top', async (req) => { party.adminTop(req.params.qid); changed(); return { ok: true }; });
      adm.post('/queue/:qid/unpin', async (req) => { party.adminUnpin(req.params.qid); changed(); return { ok: true }; });
      adm.post('/queue/reorder', async (req) => { party.adminReorder(req.body?.qids); changed(); return { ok: true }; });
      adm.delete('/queue/:qid', async (req) => { party.removeTrack(req.params.qid, null); changed(); return { ok: true }; });
      adm.post('/queue/:qid/restore', async (req) => { party.restoreTrack(req.params.qid); changed(); return { ok: true }; });
      adm.post('/queue/clear', async () => { const n = party.clearQueue(); changed(); return { ok: true, cleared: n }; });
      adm.post('/queue/clear/restore', async () => { const n = party.restoreCleared(); changed(); return { ok: true, restored: n }; });

      adm.post('/guests/:id/kick', async (req) => {
        const g = party.kick(req.params.id);
        hub.drop((c) => c.guestId === g.id);
        changed();
        return { ok: true };
      });
      adm.post('/guests/:id/ban', async (req) => {
        const g = party.ban(req.params.id);
        hub.drop((c) => c.guestId === g.id);
        changed();
        return { ok: true };
      });
      adm.post('/guests/:id/unban', async (req) => { party.unban(req.params.id); changed(); return { ok: true }; });

      // ----- historial, playlists y resumen -----
      function historyFor(partyId) {
        if (!partyId || partyId === 'current') {
          if (s.party?.active) return { party: s.party, history: party.partyHistory() };
          const last = library.data.parties[0];
          if (!last) fail(404, 'no_party', 'err.noPartiesYet');
          return { party: last, history: last.history };
        }
        const p = library.getParty(String(partyId));
        if (!p) {
          if (s.party?.id === partyId) return { party: s.party, history: party.partyHistory() };
          fail(404, 'not_found', 'err.partyNotFound');
        }
        return { party: p, history: p.history };
      }
      function playlistOpts(b = {}) {
        const likeType = ['total', 'play', 'queue'].includes(b.likeType) ? b.likeType : 'total';
        const order = ['likes_desc', 'likes_asc', 'played_asc', 'played_desc', 'added_asc', 'added_desc'].includes(b.order) ? b.order : 'played_asc';
        const minLikes = Number.isInteger(b.minLikes) && b.minLikes >= 0 && b.minLikes <= 1000 ? b.minLikes : 0;
        const { trackIds } = b;
        if (trackIds !== undefined) {
          if (!Array.isArray(trackIds) || trackIds.length > 2000 || !trackIds.every((id) => typeof id === 'string')) fail(400, 'bad_tracks', 'err.tracks');
          if (!trackIds.length) fail(409, 'empty', 'err.emptySelection');
        }
        return { trackIds, likeType, order, minLikes, includeFiller: b.includeFiller !== false };
      }
      function withNowPlaying(history) {
        const np = s.nowPlaying;
        if (!s.party?.active || !np || !(np.maxProgress > 30000) || history.some((h) => h.trackId === np.trackId && h.playedAt >= (np.at - np.progressMs))) return history;
        if (!party.belongs({ addedBy: np.fromQueue?.addedBy, playLikes: (np.playLikes || []).length })) return history;
        return [...history, {
          trackId: np.trackId, uri: np.uri, name: np.name, artists: np.artists, image: np.image, addedBy: np.fromQueue?.addedBy || null,
          playedAt: Date.now(), addedAt: np.addedAt, queueLikes: np.queueLikes || 0, playLikes: (np.playLikes || []).length, filler: np.fromQueue ? null : (np.filler || 'host'),
        }];
      }

      adm.get('/history/:partyId', async (req) => {
        const { party: p, history } = historyFor(req.params.partyId);
        return { party: { id: p.id, name: p.name, startedAt: p.startedAt, endedAt: p.endedAt || null }, summary: summarize(history, p), history: [...history].reverse().map(adminHist) };
      });

      adm.post('/playlist/preview', async (req) => {
        const { history } = historyFor(req.body?.partyId);
        const list = selectForPlaylist(withNowPlaying(history), playlistOpts(req.body));
        return { count: list.length, items: list.slice(0, 8).map((h) => ({ name: h.name, artists: h.artists, queueLikes: h.queueLikes, playLikes: h.playLikes })) };
      });

      adm.post('/playlist', async (req) => {
        if (spotify.disabled.has('playlists')) fail(503, 'disabled', 'err.playlistsDisabled');
        const { party: p, history } = historyFor(req.body?.partyId);
        const opts = playlistOpts(req.body);
        const list = selectForPlaylist(withNowPlaying(history), opts);
        if (!list.length) fail(409, 'empty', 'err.emptySelection');
        const lang = reqLang(req);
        const day = new Date(p.startedAt || Date.now()).toLocaleDateString(lang === 'es' ? 'es-ES' : 'en-GB');
        const name = String(req.body?.name || '').trim().slice(0, 100) || `${p.name || tr(lang, 'misc.party')} (${day})`;
        try {
          return await spotify.createPlaylist(name, list.map((h) => h.uri), tr(lang, 'misc.playlistDated', { day }));
        } catch (e) {
          if (e instanceof SpotifyError && (e.status === 403 || e.status === 404)) {
            throw new PartyError(502, 'playlist_failed', 'err.playlistFailed');
          }
          throw e;
        }
      });

      adm.post('/summary/show', async (req) => {
        s.showSummary = req.body?.on === true;
        store.save(); changed();
        return { ok: true, showSummary: s.showSummary };
      });

      function checkPresetBody(body, keys) {
        if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some((k) => !keys.includes(k))) fail(400, 'bad_preset', 'err.presetData');
      }
      function findPreset(id) {
        const preset = s.presets.find((p) => p.id === id);
        if (!preset) fail(404, 'no_preset', 'err.presetNotFound');
        return preset;
      }
      function readPreset(body, preset) {
        checkPresetBody(body, ['name', 'desc', 'settings']);
        const name = body.name === undefined ? preset?.name : typeof body.name === 'string' && body.name.trim();
        if (!name || name.length > 30) fail(400, 'bad_name', 'err.presetName');
        if (s.presets.some((p) => p !== preset && p.name.toLowerCase() === name.toLowerCase())) fail(400, 'bad_name', 'err.presetDuplicate');
        const desc = body.desc === undefined ? preset?.desc ?? '' : body.desc;
        if (typeof desc !== 'string' || desc.length > 80) fail(400, 'bad_desc', 'err.presetDescription');
        const settings = preset && body.settings === undefined ? preset.settings : { ...(preset?.settings ?? DEFAULT_SETTINGS), ...validateSettings(body.settings) };
        return { name, desc, settings };
      }
      function savePresets() {
        store.save(); changed();
        return s.presets;
      }
      adm.post('/presets', async (req) => {
        if (s.presets.length >= 20) fail(400, 'preset_limit', 'err.presetLimit');
        s.presets.push({ id: randId(), ...readPreset(req.body) });
        return savePresets();
      });
      adm.put('/presets/:id', async (req) => {
        const preset = findPreset(req.params.id);
        Object.assign(preset, readPreset(req.body, preset));
        return savePresets();
      });
      adm.delete('/presets/:id', async (req) => {
        if (req.body !== undefined) checkPresetBody(req.body, []);
        const preset = findPreset(req.params.id);
        s.presets.splice(s.presets.indexOf(preset), 1);
        return savePresets();
      });
      adm.post('/presets/reset', async (req) => {
        if (req.body !== undefined) checkPresetBody(req.body, []);
        s.presets = defaultPresets();
        return savePresets();
      });

      adm.get('/qr.svg', async (req, reply) => {
        if (!party.active) fail(404, 'no_party', 'err.noActiveParty');
        const url = accounts ? invitationUrl(cfg, s.party) + '/' : cfg.PUBLIC_URL + '/?p=' + s.party.pin;
        const svg = await QRCode.toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' });
        return reply.header('Content-Type', 'image/svg+xml').header('Cache-Control', 'no-store').send(svg);
      });
    }, { prefix: '/admin' });

    // ----- OAuth Spotify -----
    if (!relay) api.get('/spotify/login', async (req, reply) => {
      needAdmin(req);
      if (cfg.MOCK) { spotify.mockConnect(); engine.nudge(50); changed(); return reply.redirect(`${cfg.BASE_PATH}/admin/?spotify=ok`); }
      if (!spotify.configured) return reply.redirect(`${cfg.BASE_PATH}/admin/?spotify=nocreds`);
      const state = randToken(18);
      reply.setCookie('fiesta_oauth', state, cookieOpts(cfg, { maxAgeS: 600, path: `${cfg.BASE_PATH}/api/spotify` }));
      return reply.redirect(spotify.authUrl(state));
    });
    if (!relay) api.get('/spotify/callback', async (req, reply) => {
      needAdmin(req);
      const { code, state, error } = req.query || {};
      const saved = req.cookies.fiesta_oauth;
      reply.clearCookie('fiesta_oauth', cookieOpts(cfg, { path: `${cfg.BASE_PATH}/api/spotify` }));
      const back = (q) => reply.redirect(`${cfg.BASE_PATH}/admin/?${q}`);
      if (error) return back('spotify=denied');
      if (!code || !state || !saved || !safeEqual(state, saved)) return back('spotify=state');
      try {
        await spotify.exchangeCode(String(code));
      } catch (e) {
        app.log.warn('callback: ' + e.message);
        return back('spotify=error');
      }
      s.player.status = 'ok';
      engine.nudge(100); changed();
      return back('spotify=ok');
    });

    // ----- utilidades solo en mock -----
    if (cfg.MOCK) {
      if (relay) {
        // El adaptador HTTP usa credenciales ficticias propias, incluso si el navegador aloja otra fiesta.
        let mockBearer = 'mock-access-0';
        const respond = async (reply, result) => {
          const retry = result.headers.get('retry-after');
          if (retry) reply.header('retry-after', retry);
          return reply.code(result.status).type('application/json').send(await result.text());
        };
        api.addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string' }, (_req, body, done) => done(null, body));
        api.post('/_mock/spotify/token', async (req, reply) => {
          const params = new URLSearchParams(req.body);
          if (params.get('grant_type') === 'refresh_token' && !params.has('refresh_token')) params.set('refresh_token', 'mock-refresh');
          const result = await mock.http('https://accounts.spotify.com/api/token', { method: 'POST', body: params });
          const body = await result.text();
          if (result.ok) mockBearer = JSON.parse(body).access_token;
          return reply.code(result.status).type('application/json').send(body);
        });
        api.all('/_mock/spotify/v1/*', async (req, reply) => {
          const url = 'https://api.spotify.com/v1/' + req.params['*'] + new URL(req.url, 'http://localhost').search;
          return respond(reply, await mock.http(url, { method: req.method,
            headers: { authorization: req.headers.authorization || 'Bearer ' + mockBearer }, body: req.body }));
        });
      }
      api.get('/_mock/state', async () => ({ mock: mock.ctl.snapshot(), state: { fed: s.fed, queue: s.queue.map((q) => q.name), nowPlaying: s.nowPlaying?.name, pausedByUs: s.pausedByUs, status: s.player.status } }));
      api.post('/_mock/:action', async (req) => {
        const c = mock.ctl; const v = req.body?.value;
        switch (req.params.action) {
          case 'speed': c.setSpeed(v); break;
          case 'disconnect': c.disconnectDevice(); break;
          case 'connect': c.connectDevice(); break;
          case 'rate429': c.rateLimit(v ?? 5); break;
          case 'fail': c.failNext(v ?? 1); break;
          case 'filler': c.startFiller(v ?? 5); break;
          case 'expire': c.expireAccessToken(); break;
          case 'revoke': c.revokeRefresh(); break;
          case 'resetsearch': searchCache.map.clear(); break;
          default: fail(404, 'unknown', 'err.unknownAction');
        }
        engine.nudge(50);
        return { ok: true };
      });
    }

    api.setNotFoundHandler((req, reply) => reply.code(404).send({ error: 'not_found', message: tr(reqLang(req), 'err.notFound') }));
  }, { prefix: API });

  // ================= estaticos =================
  app.get(cfg.BASE_PATH, async (req, reply) => reply.redirect(cfg.BASE_PATH + '/'));
  // la portada para crear fiestas solo existe en el modo público (la sirve public.js)
  for (const p of ['/cuenta', '/cuenta/', '/cuenta/index.html', '/inicio', '/inicio/', '/inicio/index.html', '/unirse', '/unirse/', '/unirse/index.html', '/conectar', '/conectar/', '/conectar/index.html', '/privacidad', '/privacidad/', '/privacidad/index.html', '/estadisticas', '/estadisticas/', '/estadisticas/index.html']) app.get(cfg.BASE_PATH + p, async (req, reply) => reply.code(404).type('text/plain; charset=utf-8').send('Not found'));
  await app.register(fastifyStatic, {
    root: cfg.PUBLIC_DIR,
    prefix: cfg.BASE_PATH + '/',
    redirect: true,
    index: 'index.html',
    maxAge: 0,
    cacheControl: true,
    setHeaders: (res, p) => { if (/\.(js|css|html)$/.test(p)) res.header('Cache-Control', 'no-cache'); },
  });
  app.setNotFoundHandler((req, reply) => {
    if (req.url.startsWith(API)) return reply.code(404).send({ error: 'not_found', message: tr(reqLang(req), 'err.notFound') });
    return reply.code(404).type('text/plain; charset=utf-8').send('Not found');
  });

  // limpieza periodica
  const gc = setInterval(() => {
    limiters.search.prune(); limiters.action.prune(); limiters.adminLogin.prune(); limiters.joinFail.prune(); limiters.joinAll.prune(); limiters.codes.prune();
    party.pruneKnown();
  }, 5 * 60 * 1000);
  gc.unref();

  if (relay) app.addHook('preClose', async () => { engine.stop(); relayHub.close(); hub.close(); });
  app.addHook('onClose', async () => {
    engine.stop(); hub.close(); clearInterval(gc); store.flush(); library.flush();
  });

  return { app, store, party, engine, spotify, hub, mock, ctx, expire };
}

// ---------- arranque ----------
// El arranque va en una función y no con await en la raíz del módulo: public.js importa createApp de este
// archivo, y si server.js siguiera esperando en su nivel superior, los dos módulos se esperarían para siempre.
async function main() {
  const problems = assertConfig();
  if (problems.length) { console.error('Incomplete configuration (see .env.example):\n- ' + problems.join('\n- ')); process.exit(1); }
  // el modo público se carga solo si hace falta (public.js usa createApp)
  const { app, engine } = config.PUBLIC_MODE ? await (await import('./public.js')).createPublicApp(config, { logger: true }) : await createApp(config, { logger: true });
  await app.listen({ port: config.PORT, host: '0.0.0.0' });
  engine?.start();
  console.log(`fiesta escuchando en ${config.PUBLIC_URL} (puerto ${config.PORT}, mock=${config.MOCK}, modo=${config.PUBLIC_MODE ? 'público' : 'personal'})`);
  const bye = async () => { try { await app.close(); } finally { process.exit(0); } };
  process.on('SIGTERM', bye); process.on('SIGINT', bye);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) main().catch((e) => { console.error(e); process.exit(1); });
