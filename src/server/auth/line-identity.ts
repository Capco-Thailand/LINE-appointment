export interface LineIdentity {
  subject: string;
  displayName: string;
  pictureUrl?: string;
}

export interface LineIdentityVerifier {
  /** Returns null when the token does not establish a valid LINE identity. */
  verifyIdToken(idToken: string): Promise<LineIdentity | null>;
}

export function createLineIdentityVerifier(channelId: string): LineIdentityVerifier {
  return {
    async verifyIdToken(idToken) {
      const response = await fetch('https://api.line.me/oauth2/v2.1/verify', {
        method: 'POST',
        body: new URLSearchParams({ id_token: idToken, client_id: channelId }),
        redirect: 'error',
        signal: AbortSignal.timeout(10_000),
      });
      if (response.status === 400) return null;
      if (!response.ok) throw new Error('LINE verification unavailable');

      const claims: unknown = await response.json();
      if (!claims || typeof claims !== 'object') return null;
      const { iss, aud, exp, sub, name, picture } = claims as Record<string, unknown>;
      if (iss !== 'https://access.line.me' || aud !== channelId
        || typeof exp !== 'number' || !Number.isSafeInteger(exp) || exp <= Date.now() / 1000
        || typeof sub !== 'string' || !/^U[0-9a-f]{32}$/.test(sub)
        || typeof name !== 'string' || !name.trim()) return null;

      return {
        subject: sub,
        displayName: name,
        pictureUrl: publicPictureUrl(picture),
      };
    },
  };
}

export function publicPictureUrl(picture: unknown): string | undefined {
  if (typeof picture !== 'string') return;
  const url = URL.parse(picture);
  if (url?.protocol === 'https:' && !url.username && !url.password) return url.href;
}
