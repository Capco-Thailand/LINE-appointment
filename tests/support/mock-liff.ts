import { isInvitationPath } from '../../src/shared/return-to';

let initialized = false;

function requireInit() {
  if (!initialized) throw new Error('LIFF methods require init');
}

function mode() {
  return sessionStorage.getItem('test-liff-mode');
}

export default {
  async init({ liffId }: { liffId: string }) {
    if (liffId !== 'synthetic-liff-id') throw new Error('Expected synthetic LIFF configuration');
    const url = new URL(location.href);
    if (mode() === 'init-failure' && !sessionStorage.getItem('test-init-failed')) {
      sessionStorage.setItem('test-init-failed', 'true');
      throw new Error('private-provider-detail');
    }
    const primaryDestination = url.searchParams.get('liff.state');
    if (isInvitationPath(primaryDestination)) {
      location.replace(primaryDestination);
      await new Promise<void>(() => {});
    }
    if (url.searchParams.has('error') && url.searchParams.has('liffOAuth2Error')) {
      throw new Error('access_denied: private-provider-detail');
    }
    if (url.searchParams.has('code')) {
      sessionStorage.setItem('test-line-logged-in', 'true');
    }
    initialized = true;
  },

  isInClient() {
    requireInit();
    return mode() === 'in-client';
  },

  getLineVersion() {
    requireInit();
    const version = sessionStorage.getItem('test-line-version');
    return version === 'unknown' || !this.isInClient() ? null : version ?? '10.11.0';
  },

  isLoggedIn() {
    requireInit();
    return this.isInClient() || sessionStorage.getItem('test-line-logged-in') === 'true';
  },

  getIDToken() {
    requireInit();
    if (!this.isLoggedIn()) return null;
    return sessionStorage.getItem('test-line-recipient') ? 'synthetic-recipient-id-token' : 'synthetic-line-id-token';
  },

  isApiAvailable(api: string) {
    requireInit();
    return api === 'shareTargetPicker' && sessionStorage.getItem('test-picker-mode') !== 'unavailable';
  },

  async shareTargetPicker(messages: unknown[]) {
    requireInit();
    const calls = JSON.parse(sessionStorage.getItem('test-picker-messages') || '[]');
    sessionStorage.setItem('test-picker-messages', JSON.stringify([...calls, messages]));
    const result = sessionStorage.getItem('test-picker-mode');
    if (result === 'failed') throw new Error('private-provider-detail');
    return result === 'cancelled' ? undefined : { status: 'success' };
  },

  logout() {
    requireInit();
    sessionStorage.removeItem('test-line-logged-in');
  },

  login({ redirectUri }: { redirectUri: string }) {
    requireInit();
    if (this.isInClient()) throw new Error('LIFF browser must log in through initialization');
    const url = new URL(redirectUri);
    if (url.href !== new URL('/', location.origin).href) throw new Error('Expected a bare application callback');
    if (mode() === 'deny-once' && !sessionStorage.getItem('test-line-denied')) {
      sessionStorage.setItem('test-line-denied', 'true');
      url.searchParams.set('error', 'access_denied');
      url.searchParams.set('liffOAuth2Error', 'true');
      url.searchParams.set('error_description', 'private-provider-detail');
    } else {
      url.searchParams.set('code', 'synthetic-oauth-code');
    }
    location.assign(url.href);
  },
};
