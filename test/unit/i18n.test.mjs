import test from 'node:test';
import assert from 'node:assert/strict';
import { en, es } from '../../web/src/lib/i18n-dict.ts';

test('los diccionarios comparten claves, plurales y variables', () => {
  assert.deepEqual(Object.keys(en).sort(), Object.keys(es).sort());
  const variables = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
  for (const [key, value] of Object.entries(es)) {
    assert.equal(typeof en[key], typeof value, key);
    if (typeof value === 'string') assert.deepEqual(variables(value), variables(en[key]), key);
    else {
      assert.deepEqual(Object.keys(value).sort(), ['one', 'other'], key);
      assert.deepEqual(Object.keys(en[key]).sort(), ['one', 'other'], key);
      for (const form of ['one', 'other']) assert.deepEqual(variables(value[form]), variables(en[key][form]), key);
    }
  }
});
