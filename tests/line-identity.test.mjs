import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMockLineIdentityVerifier } from './support/mock-line-identity.ts';

test('F05 local LINE verifier accepts synthetic identity and rejects an invalid token', async () => {
  const local = createMockLineIdentityVerifier('local');
  assert.deepEqual(await local.verifyIdToken('synthetic-line-id-token'), {
    subject: 'synthetic-line-user',
    displayName: 'Synthetic LINE User',
  });
  assert.equal(await local.verifyIdToken('invalid-line-id-token'), null);
  assert.equal(await local.verifyIdToken(''), null);
  assert.equal((await createMockLineIdentityVerifier('test').verifyIdToken('synthetic-line-id-token'))?.subject, 'synthetic-line-user');
});

test('F05 the LINE mock refuses every non-local and unspecified configuration', () => {
  for (const environment of ['staging', 'production', 'preview', 'LOCAL', '', undefined]) {
    assert.throws(() => createMockLineIdentityVerifier(environment), /LINE identity mock requires local or test/);
  }
});
