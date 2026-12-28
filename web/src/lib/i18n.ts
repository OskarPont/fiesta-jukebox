import { useSyncExternalStore } from 'react';
import { en, es } from './i18n-dict';
import { store } from './store';

type Lang = 'en' | 'es';
type Key = keyof typeof es;
export type Message = string | { key: Key };
export const messageText = (message: Message) => typeof message === 'string' ? message : t(message.key);
const supported = (value: string | null): value is Lang => value === 'es' || value === 'en';
const browserLang = (): Lang => (navigator.languages?.[0] || navigator.language || '').toLowerCase().startsWith('es') ? 'es' : 'en';
const saved = store.get('fiesta.lang');
let lang: Lang = supported(saved) ? saved : browserLang();
const listeners = new Set<() => void>();
export const getLang = () => lang;
export const getLocale = () => lang === 'es' ? 'es-ES' : 'en-GB';

export function t(key: Key, vars: Record<string, string | number> = {}) {
  const entry = (lang === 'es' ? es : en)[key];
  const text = typeof entry === 'string' ? entry : entry[vars.n === 1 ? 'one' : 'other'];
  return text.replace(/\{(\w+)\}/g, (_, name) => String(vars[name] ?? ''));
}

function change(next: Lang) {
  if (next === lang) return;
  lang = next;
  for (const notify of listeners) notify();
}

export function setLang(next: Lang) {
  if (!supported(next)) return;
  store.set('fiesta.lang', next);
  change(next);
}

export function initPage(page: 'guest' | 'admin' | 'tv' | 'home' | 'join' | 'account' | 'privacy' | 'stats') {
  const update = () => {
    document.documentElement.lang = lang;
    document.title = t(`${page}.pageTitle`);
    const description = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    if (description) description.content = t('guest.pageDescription');
  };
  update();
  listeners.add(update);
  // con el teclado los botones y los plegables cambian al momento (controls.css)
  window.addEventListener('keydown', (e) => { if (!e.metaKey && !e.ctrlKey) document.documentElement.dataset.keys = ''; }, true);
  window.addEventListener('pointerdown', () => { delete document.documentElement.dataset.keys; }, true);
  window.addEventListener('storage', (event) => {
    if (event.key === 'fiesta.lang' || event.key === null) {
      const current = store.get('fiesta.lang');
      change(supported(current) ? current : browserLang());
    }
  });
}

function subscribe(notify: () => void) {
  listeners.add(notify);
  return () => { listeners.delete(notify); };
}

export function useT() {
  const lang = useSyncExternalStore(subscribe, getLang);
  return { t, lang, setLang };
}
