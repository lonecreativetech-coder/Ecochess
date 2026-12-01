import test from 'node:test';
import assert from 'node:assert/strict';
import { validateUsernameFormat } from '../src/auth/username.js';

test('validateUsernameFormat accepts valid usernames and strips leading @', () => {
  assert.deepEqual(validateUsernameFormat('@SwiftBeaver_42'), {
    valid: true,
    normalized: 'SwiftBeaver_42',
  });
});

test('validateUsernameFormat rejects invalid length, characters, and blocked words', () => {
  assert.equal(validateUsernameFormat('ab').valid, false);
  assert.equal(validateUsernameFormat('has space').valid, false);
  assert.equal(validateUsernameFormat('EcoChessAdmin').valid, false);
});
