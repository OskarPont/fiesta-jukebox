import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { MESSAGES, pickLang, reqLang, tr } from '../../src/i18n.js';

test('los mensajes del servidor comparten claves y variables', () => {
  const { en, es } = MESSAGES;
  assert.deepEqual(Object.keys(en).sort(), Object.keys(es).sort());
  const variables = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
  for (const [key, value] of Object.entries(en)) assert.deepEqual(variables(value), variables(es[key]), key);
});

test('todas las claves usadas en src existen en el diccionario', () => {
  const src = new URL('../../src/', import.meta.url);
  for (const file of fs.readdirSync(src, { recursive: true })) {
    if (!file.endsWith('.js') || file === 'i18n.js') continue;
    const source = fs.readFileSync(new URL(file, src), 'utf8');
    for (const [, key] of source.matchAll(/['"`]((?:err|toast|alert|spotify|misc)\.[\w.]+)['"`]/g)) {
      if (key !== 'spotify.json') assert.ok(Object.hasOwn(MESSAGES.en, key), file + ': ' + key);
    }
  }
});

test('se usa el primer idioma compatible y el inglés por defecto', () => {
  for (const [value, lang] of [['es-ES,es;q=0.9', 'es'], ['en-US', 'en'], ['fr, ES-mx, en', 'es'], ['en, es', 'en'], ['fr', 'en'], ['', 'en'], [undefined, 'en'], [['es'], 'en']]) assert.equal(pickLang(value), lang);
  assert.equal(reqLang({ headers: { 'x-fiesta-lang': 'es', 'accept-language': 'en' }, query: { lang: 'en' } }), 'es');
  assert.equal(reqLang({ headers: { 'accept-language': 'en' }, query: { lang: 'es' } }), 'es');
  assert.equal(reqLang({ headers: { 'accept-language': 'es' } }), 'es');
  assert.equal(reqLang({ headers: {} }), 'en');
});

test('tr sustituye variables y conserva una clave desconocida', () => {
  assert.equal(tr('es', 'toast.add', { name: 'Laura', song: 'Fuego' }), 'Laura añadió Fuego');
  assert.equal(tr('fr', 'toast.add', { name: 'Laura', song: 'Fuego' }), 'Laura added Fuego');
  assert.equal(tr('es', 'missing'), 'missing');
});
