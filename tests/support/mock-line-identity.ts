import type { LineIdentityVerifier } from '../../src/server/auth/line-identity';

export function createMockLineIdentityVerifier(environment: string | undefined): LineIdentityVerifier {
  if (environment !== 'local' && environment !== 'test') {
    throw new Error('LINE identity mock requires local or test configuration');
  }

  return {
    async verifyIdToken(idToken) {
      if (idToken === 'synthetic-recipient-id-token') return { subject: 'synthetic-recipient', displayName: 'Synthetic Recipient' };
      if (idToken !== 'synthetic-line-id-token') return null;
      return { subject: 'synthetic-line-user', displayName: 'Synthetic LINE User' };
    },
  };
}
