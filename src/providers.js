import * as oidc from 'openid-client';
import { cookieOpts } from './auth.js';
import { WindowLimiter } from './util.js';

export const FLOW_MINUTES = 10;

export function installProviders(app, cfg, { providers, session, sign, create, get, run, emailOf }) {
  const enabled = [];
  const base = cfg.BASE_PATH + '/cuenta/';
  const flows = new Map();
  const limit = new WindowLimiter({ max: 20, windowMs: 600000 });
  const timer = setInterval(() => {
    limit.prune();
    for (const [key, f] of flows) if (f.expires < Date.now()) flows.delete(key);
  }, 60000).unref();
  app.addHook('onClose', async () => clearInterval(timer));
  app.addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string' }, (_req, body, done) =>
    done(null, body),
  );
  for (const [provider, issuer] of Object.entries({
    google: 'https://accounts.google.com',
    apple: 'https://appleid.apple.com',
  })) {
    const apple = provider === 'apple';
    const id = cfg[provider.toUpperCase() + '_CLIENT_ID'];
    const password = cfg[provider.toUpperCase() + '_CLIENT_SECRET'];
    if (!providers?.[provider] && !(id && password)) continue;
    enabled.push(provider);
    const start = base + provider;
    const callback = start + '/callback';
    const uri = cfg.PUBLIC_URL + '/cuenta/' + provider + '/callback';
    const cookie = 'fiesta_flow_' + provider;
    const opts = { ...cookieOpts(cfg, { path: callback, maxAgeS: FLOW_MINUTES * 60 }), sameSite: apple ? 'none' : 'lax' };
    const failure = base + '?error=provider';
    let client = providers?.[provider];
    app.get(start, async (req, reply) => {
      if (!limit.allowed(req.ip) || flows.size >= 1000) return reply.redirect(failure);
      limit.hit(req.ip);
      try {
        client ??= await oidc.discovery(new URL(issuer), id, password, oidc.ClientSecretPost(password));
        const state = oidc.randomState(),
          nonce = oidc.randomNonce(),
          verifier = oidc.randomPKCECodeVerifier();
        const code_challenge = await oidc.calculatePKCECodeChallenge(verifier);
        const u = session(req);
        if (u && req.query.link !== '1') return reply.redirect(base);
        if (!u && req.query.link === '1') return reply.redirect(failure);
        const key = oidc.randomState();
        flows.set(key, { provider, state, nonce, verifier, sid: u?.sid, expires: Date.now() + FLOW_MINUTES * 60000 });
        const url = oidc.buildAuthorizationUrl(client, {
          redirect_uri: uri,
          scope: 'openid email',
          state,
          nonce,
          code_challenge,
          code_challenge_method: 'S256',
          ...(apple ? { response_mode: 'form_post' } : {}),
        });
        return reply.setCookie(cookie, key, opts).redirect(url.href);
      } catch {
        return reply.redirect(failure);
      }
    });
    app.route({
      method: apple ? 'POST' : 'GET',
      url: callback,
      handler: async (req, reply) => {
        const key = req.cookies[cookie],
          f = flows.get(key);
        flows.delete(key);
        reply.clearCookie(cookie, { path: callback });
        if (!f || f.provider !== provider || f.expires <= Date.now()) return reply.redirect(failure);
        try {
          const url = new URL(uri);
          url.search = apple ? req.body : new URL(req.url, cfg.ORIGIN).search;
          const tokens = await oidc.authorizationCodeGrant(client, url, {
            expectedState: f.state,
            expectedNonce: f.nonce,
            pkceCodeVerifier: f.verifier,
            idTokenExpected: true,
          });
          const claims = tokens.claims();
          const email = emailOf(claims.email);
          const verified = claims.email_verified === true || claims.email_verified === 'true';
          const known = get('SELECT uid FROM identities WHERE provider=? AND sub=?', provider, claims.sub);
          const owner = f.sid && get('SELECT uid FROM sessions WHERE id=? AND expires>?', f.sid, Date.now());
          if (f.sid && !owner) return reply.redirect(failure);
          if (known && owner && known.uid !== owner.uid) return reply.redirect(failure);
          let uid = known?.uid;
          if (!uid) {
            if (!verified || !email) return reply.redirect(failure);
            const match = get('SELECT id FROM users WHERE email=?', email);
            if (owner && match && owner.uid !== match.id) return reply.redirect(failure);
            uid = owner?.uid || match?.id || create(email);
            run('INSERT INTO identities VALUES(?,?,?)', provider, claims.sub, uid);
          }
          if (!owner) sign(req, reply, uid);
          return reply.code(303).redirect(base + (owner ? '?profile=1' : ''));
        } catch {
          return reply.redirect(failure);
        }
      },
    });
  }
  return enabled;
}
