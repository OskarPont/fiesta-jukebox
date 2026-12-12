import test from 'node:test';
import assert from 'node:assert/strict';
import { issues, validClientId, registrationRequired, tokenIssue } from '../../web/src/lib/spotify-setup.ts';

test('Client ID accepts trimmed hex and restricts the demo shortcut to mock parties', () => {
  assert.ok(validClientId('  ' + 'Ab09'.repeat(8) + ' ', false));
  assert.ok(validClientId('mock', true));
  for (const id of ['', 'a'.repeat(31), 'a'.repeat(33), 'g'.repeat(32), 'mock']) {
    assert.equal(validClientId(id, false), false);
  }
});

test('connection errors point to the field the host can correct', () => {
  assert.equal(issues[tokenIssue('invalid_client')].step, 3);
  assert.equal(issues[tokenIssue('invalid_grant', 'Incorrect redirect URI')].step, 2);
  assert.equal(tokenIssue('invalid_grant', 'Code expired'), 'generic');
  assert.equal(tokenIssue('unavailable'), 'generic');
  assert.ok(registrationRequired(403, 'User not registered in the Developer Dashboard'));
  assert.ok(registrationRequired(403, '{"error":{"message":"User is not registered"}}'));
  assert.equal(registrationRequired(401, 'User not registered'), false);
  assert.equal(registrationRequired(403, 'Premium required'), false);
});
