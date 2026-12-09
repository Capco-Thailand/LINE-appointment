import liff from '@line/liff';
import { safeReturnTo } from '../shared/return-to.ts';

type Retry = { kind: 'reload' | 'login'; returnTo: string };

export type LineAccess =
  | { kind: 'sign-in' | 'verified'; returnTo: string }
  | { kind: 'failed'; retry?: Retry };

const returnKey = 'gathering.line.returnTo';
const callback = getLineCallback();

function getLineCallback(): 'denied' | 'success' | undefined {
  if (window.location.pathname !== '/') return;
  const params = new URLSearchParams(window.location.search);
  if (params.has('error')) return 'denied';
  if (params.has('code')) return 'success';
}

function intendedRoute(): string {
  if (!callback) return safeReturnTo(window.location.pathname);
  try {
    return safeReturnTo(sessionStorage.getItem(returnKey));
  } catch {
    return '/';
  }
}

function rememberRoute(returnTo: string) {
  try {
    if (returnTo === '/') sessionStorage.removeItem(returnKey);
    else sessionStorage.setItem(returnKey, returnTo);
  } catch {
    // Some browsers block storage. The callback can still return home.
  }
}

function clearLineCredentials() {
  const url = new URL(window.location.href);
  const fragment = new URLSearchParams(url.hash.slice(1));
  const credentialFields = ['access_token', 'id_token', 'context_token', 'feature_token', 'mst_challenge', 'mst_verifier', 'msit'];
  if (!callback && !credentialFields.some((field) => fragment.has(field))) return;

  if (callback) url.search = '';
  url.hash = '';
  window.history.replaceState(window.history.state, '', url);
}

export async function checkLineAccess(): Promise<LineAccess> {
  const liffId: string | undefined = import.meta.env.VITE_LIFF_ID;
  if (!liffId) return { kind: 'failed' };

  try {
    try {
      await liff.init({ liffId });
    } finally {
      clearLineCredentials();
    }

    const returnTo = intendedRoute();
    if (callback === 'denied') {
      return { kind: 'failed', retry: { kind: 'reload', returnTo } };
    }

    const inClient = liff.isInClient();
    if (!liff.isLoggedIn()) {
      return inClient
        ? { kind: 'failed', retry: { kind: 'reload', returnTo } }
        : { kind: 'sign-in', returnTo };
    }

    const retry: Retry = { kind: inClient ? 'reload' : 'login', returnTo };
    const idToken = liff.getIDToken();
    if (!idToken) return { kind: 'failed', retry };

    const response = await fetch('/api/auth/line', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      referrerPolicy: 'origin',
      redirect: 'error',
      body: JSON.stringify({ idToken, returnTo }),
    });
    if (response.status === 401) return { kind: 'failed', retry };
    if (!response.ok) return { kind: 'failed' };
    const { data } = await response.json();
    if (typeof data?.user?.id !== 'string' || !data.user.id) return { kind: 'failed' };
    rememberRoute('/');
    return { kind: 'verified', returnTo: safeReturnTo(data.returnTo) };
  } catch {
    if (callback) return { kind: 'failed', retry: { kind: 'reload', returnTo: intendedRoute() } };
    return { kind: 'failed' };
  }
}

export function startLineSignIn(returnTo: string, renew: boolean) {
  rememberRoute(safeReturnTo(returnTo));
  if (renew) liff.logout();
  liff.login({ redirectUri: new URL('/', window.location.origin).href });
}
