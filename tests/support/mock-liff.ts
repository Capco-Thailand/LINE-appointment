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
    if (primaryDestination === '/e/synthetic-invite') {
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

  isLoggedIn() {
    requireInit();
    return this.isInClient() || sessionStorage.getItem('test-line-logged-in') === 'true';
  },

  getIDToken() {
    requireInit();
    return this.isLoggedIn() ? 'synthetic-line-id-token' : null;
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
