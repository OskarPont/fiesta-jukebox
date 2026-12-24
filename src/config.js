import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pickPublicUrl } from './util.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const env = process.env;

const MOCK = env.SPOTIFY_MOCK === '1';
const PORT = parseInt(env.PORT || '3000', 10);
const BASE_PATH = ('/' + (env.BASE_PATH ?? '/fiesta').replace(/^\/+|\/+$/g, '')).replace(/^\/$/, '');
const PUBLIC_URL = pickPublicUrl(env.PUBLIC_URL || `http://127.0.0.1:${PORT}${BASE_PATH}`);

/**
 * Proxies de confianza para leer la IP real (X-Forwarded-For). Por defecto, solo redes locales y
 * privadas (un proxy inverso en la misma maquina o en la red de Docker). Acepta "false", un numero
 * de saltos o una lista de IPs/subredes separadas por comas. Nunca uses "true" en un servidor publico.
 */
export function parseTrustProxy(v) {
  const s = String(v ?? '').trim();
  if (!s) return 'loopback,linklocal,uniquelocal';
  if (s === 'false') return false;
  if (s === 'true') return true;
  if (/^\d+$/.test(s)) return parseInt(s, 10);
  return s;
}

export const config = {
  MOCK,
  ACCOUNTS: env.FIESTA_ACCOUNTS === '1',
  SMTP_HOST: env.SMTP_HOST, SMTP_PORT: Number(env.SMTP_PORT || 587), SMTP_USER: env.SMTP_USER,
  SMTP_PASS: env.SMTP_PASS, SMTP_FROM: env.SMTP_FROM,
  GOOGLE_CLIENT_ID: env.GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET: env.GOOGLE_CLIENT_SECRET,
  APPLE_CLIENT_ID: env.APPLE_CLIENT_ID, APPLE_CLIENT_SECRET: env.APPLE_CLIENT_SECRET,
  PUBLIC_MODE: env.FIESTA_MODE === 'public',
  // lo que la página de privacidad no puede saber por el código: con quién hablar y el plazo de registros y copias
  PRIVACY_CONTACT: (env.PRIVACY_CONTACT || '').trim(),
  PRIVACY_RETENTION_DAYS: /^\d+$/.test(env.PRIVACY_RETENTION_DAYS || '') ? Number(env.PRIVACY_RETENTION_DAYS) : 0,
  // el código no sabe si el proxy apunta las visitas, con su IP: solo se dice que no cuando quien lleva el servidor lo confirma
  PRIVACY_NO_VISIT_LOGS: env.PRIVACY_NO_VISIT_LOGS === '1',
  MAX_PARTIES: /^\d+$/.test(env.MAX_PARTIES || '') ? Number(env.MAX_PARTIES) : 200,
  MAX_HOSTS: /^\d+$/.test(env.MAX_HOSTS || '') ? Number(env.MAX_HOSTS) : 300,
  PORT,
  BASE_PATH,
  PUBLIC_URL,
  SECURE: PUBLIC_URL.startsWith('https://'),
  ORIGIN: new URL(PUBLIC_URL).origin,
  TRUST_PROXY: parseTrustProxy(env.TRUST_PROXY),
  ADMIN_KEY: env.ADMIN_KEY || '',
  COOKIE_SECRET: env.COOKIE_SECRET || '',
  DATA_DIR: env.DATA_DIR || path.resolve(here, '..', 'data'),
  PUBLIC_DIR: path.resolve(here, '..', 'dist'),
  MOCK_SPEED: Math.max(1, parseFloat(env.MOCK_SPEED || '1') || 1),
  HB_MS: parseInt(env.HB_MS || '20000', 10),
  FEED_LEAD_MS: 20000,
  REDIRECT_URI: `${PUBLIC_URL}/api/spotify/callback`,
  SCOPES: 'user-read-playback-state user-modify-playback-state user-read-currently-playing playlist-modify-private',
};

export function assertConfig() {
  const problems = [];
  if (config.ADMIN_KEY.length < 12) problems.push('ADMIN_KEY must be at least 12 characters long');
  if (config.COOKIE_SECRET.length < 16) problems.push('COOKIE_SECRET must be at least 16 characters long');
  if (!config.MOCK && !env.PUBLIC_URL) problems.push('PUBLIC_URL is required: the public URL guests use to join (e.g. https://your-domain.com/fiesta)');
  if (config.TRUST_PROXY === true) problems.push('TRUST_PROXY=true lets clients fake their IP: set the IP or subnet of your proxy, or leave it empty');
  if (config.PUBLIC_MODE && config.ACCOUNTS) {
    if (!config.SECURE) problems.push('Host accounts require HTTPS');
    if (!config.SMTP_HOST || !config.SMTP_USER || !config.SMTP_PASS || !config.SMTP_FROM) problems.push('Configure SMTP for host accounts');
  }
  return problems;
}
