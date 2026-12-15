import liff from '@line/liff';
import { safeReturnTo, unavailableInvitePath } from '../shared/return-to.ts';

type Retry = { kind: 'reload'; returnTo: string } | { kind: 'sign-in'; returnTo: string; renew?: boolean };

export type LineAccess =
  | { kind: 'sign-in' | 'expired' | 'signed-out'; returnTo: string }
  | { kind: 'verified'; csrfToken: string; returnTo: string }
  | { kind: 'failed'; retry?: Retry; reopenLine?: boolean };

const returnKey = 'gathering.line.returnTo';
const pendingKey = 'gathering.line.signInPending';
const credentialFields = ['access_token', 'id_token', 'context_token', 'feature_token', 'mst_challenge', 'mst_verifier', 'msit'];
const liffId: string | undefined = import.meta.env.VITE_LIFF_ID;
let initialization: Promise<void> | undefined;

function initializeLine() {
  if (!liffId) throw new Error('LINE sign-in is unavailable');
  initialization ??= liff.init({ liffId }).catch((error: unknown) => {
    initialization = undefined;
    throw error;
  });
  return initialization;
}

export function invitationUrl(path: string) {
  return liffId ? 'https://liff.line.me/' + encodeURIComponent(liffId) + path : new URL(path, window.location.origin).href;
}

export async function shareInvitation(text: string) {
  if (!liffId) return 'unavailable';
  try {
    await initializeLine();
    if (!liff.isLoggedIn() || !liff.isApiAvailable('shareTargetPicker')) return 'unavailable';
    const result = await liff.shareTargetPicker([{ type: 'text', text }]);
    if (result?.status === 'success') return 'sent';
    if (!liff.isInClient()) return 'cancelled';
    // Older LINE clients resolve as soon as the picker opens and omit the result.
    const [, major, minor] = /^(\d+)\.(\d+)\.\d+$/.exec(liff.getLineVersion() ?? '') ?? [];
    return Number(major) > 10 || (Number(major) === 10 && Number(minor) >= 11) ? 'cancelled' : 'unknown';
  } catch {
    return 'failed';
  }
}

function getLineCallback(url: URL): 'denied' | 'success' | undefined {
  if (url.pathname !== '/') return;
  if (url.searchParams.has('error')) return 'denied';
  if (url.searchParams.has('code')) return 'success';
}

function pendingReturnTo(): string | undefined {
  try {
    if (sessionStorage.getItem(pendingKey) === '1') return safeReturnTo(sessionStorage.getItem(returnKey));
  } catch {
    // The callback can only complete an intent that the app can read.
  }
}

function rememberSignIn(returnTo: string) {
  sessionStorage.setItem(pendingKey, '1');
  try {
    if (returnTo === '/') sessionStorage.removeItem(returnKey);
    else sessionStorage.setItem(returnKey, returnTo);
  } catch {
    // The app can still recognize the callback and return home.
  }
}

function clearPendingSignIn() {
  try {
    sessionStorage.removeItem(pendingKey);
    sessionStorage.removeItem(returnKey);
  } catch {
    // Browser storage may be unavailable.
  }
}

function hasLineFragment(url: URL) {
  const fragment = new URLSearchParams(url.hash.slice(1));
  return credentialFields.some((field) => fragment.has(field));
}

function clearLineCredentials(callback: ReturnType<typeof getLineCallback>, primaryState?: string) {
  const url = new URL(window.location.href);
  if (!callback && !hasLineFragment(url) && primaryState === undefined) return;
  if (callback) url.search = '';
  if (primaryState !== undefined) url.searchParams.set('liff.state', primaryState);
  url.hash = '';
  window.history.replaceState(window.history.state, '', url);
}

async function readVerified(response: Response, returnTo?: string): Promise<LineAccess> {
  const { data } = await response.json();
  if (typeof data?.user?.id !== 'string' || !data.user.id
    || typeof data.csrfToken !== 'string' || !/^[a-f0-9]{64}$/.test(data.csrfToken)) {
    return { kind: 'failed' };
  }
  return { kind: 'verified', csrfToken: data.csrfToken, returnTo: returnTo ?? safeReturnTo(data.returnTo) };
}

async function signedOutAccess(response: Response, returnTo: string): Promise<LineAccess> {
  const { error } = await response.json();
  return { kind: error?.code === 'SESSION_EXPIRED' ? 'expired' : 'sign-in', returnTo };
}

function fetchCurrentSession() {
  return fetch('/api/me', { cache: 'no-store', redirect: 'error' });
}

function invalidLineCredentials(returnTo: string): LineAccess {
  return { kind: 'failed', retry: { kind: 'sign-in', returnTo, renew: true }, reopenLine: liff.isInClient() };
}

async function bootstrap(returnTo: string): Promise<LineAccess> {
  const retry: Retry = { kind: 'sign-in', returnTo };
  try {
    const idToken = liff.getIDToken();
    if (!idToken) return invalidLineCredentials(returnTo);
    const response = await fetch('/api/auth/line', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      referrerPolicy: 'origin',
      redirect: 'error',
      body: JSON.stringify({ idToken, returnTo }),
    });
    if (response.status === 401) return invalidLineCredentials(returnTo);
    if (!response.ok) return { kind: 'failed', retry };
    const result = await readVerified(response);
    if (result.kind === 'verified') clearPendingSignIn();
    return result;
  } catch {
    return { kind: 'failed', retry };
  }
}

function returnToForLocation({ pathname, search }: URL) {
  const route = safeReturnTo(pathname === '/' ? pathname + search : pathname);
  return route === '/' && (pathname === '/e' || pathname.startsWith('/e/')) ? unavailableInvitePath : route;
}

export async function checkLineAccess(): Promise<LineAccess> {
  const url = new URL(window.location.href);
  const callback = getLineCallback(url);
  const primaryState = url.searchParams.get('liff.state');
  const pendingRoute = callback ? pendingReturnTo() : undefined;
  const returnTo = pendingRoute ?? returnToForLocation(url);

  try {
    // LIFF may finish its primary redirect before the app reads the session.
    if (pendingRoute !== undefined || primaryState !== null || hasLineFragment(url)) {
      let retryState: string | undefined;
      try {
        await initializeLine();
      } catch (error) {
        if (pendingRoute !== undefined || primaryState === null) throw error;
        retryState = primaryState;
        return { kind: 'failed' };
      } finally {
        clearLineCredentials(callback, retryState);
        if (pendingRoute !== undefined) clearPendingSignIn();
      }
      if (pendingRoute !== undefined) {
        if (callback === 'denied') return { kind: 'failed', retry: { kind: 'reload', returnTo } };
        return await bootstrap(returnTo);
      }
    } else {
      clearLineCredentials(callback);
    }

    const response = await fetchCurrentSession();
    if (response.status === 401) return await signedOutAccess(response, returnTo);
    if (response.ok) {
      const destination = returnTo === '/' && url.pathname !== '/' ? '/page-not-found' : returnTo;
      return await readVerified(response, destination);
    }
    return { kind: 'failed' };
  } catch {
    return { kind: 'failed', retry: { kind: 'reload', returnTo } };
  }
}

export async function startLineSignIn(returnTo: string, renew = false): Promise<LineAccess | undefined> {
  const route = safeReturnTo(returnTo);
  try {
    await initializeLine();
    const inClient = liff.isInClient();
    if (renew) {
      if (inClient) {
        window.location.replace(route);
        return;
      }
      if (liff.isLoggedIn()) liff.logout();
    }
    if (liff.isLoggedIn()) return await bootstrap(route);
    if (inClient) return { kind: 'failed', retry: { kind: 'reload', returnTo: route } };
    rememberSignIn(route);
    liff.login({ redirectUri: new URL('/', window.location.origin).href });
  } catch {
    clearPendingSignIn();
    return { kind: 'failed', retry: { kind: 'sign-in', returnTo: route } };
  }
}

function postLogout(csrfToken: string) {
  return fetch('/api/auth/logout', {
    method: 'POST',
    headers: { 'X-CSRF-Token': csrfToken },
    referrerPolicy: 'origin',
    redirect: 'error',
  });
}

export async function signOut(csrfToken: string): Promise<LineAccess | undefined> {
  try {
    const returnTo = returnToForLocation(new URL(window.location.href));
    let response = await postLogout(csrfToken);
    if (response.status === 403 && (await response.json()).error?.code === 'INVALID_CSRF') {
      response = await fetchCurrentSession();
      if (response.ok) {
        const refreshed = await readVerified(response, returnTo);
        if (refreshed.kind !== 'verified') return;
        response = await postLogout(refreshed.csrfToken);
      }
    }
    if (response.status === 204 || response.status === 401) clearPendingSignIn();
    if (response.status === 204) return { kind: 'signed-out', returnTo };
    if (response.status === 401) return await signedOutAccess(response, returnTo);
  } catch {
    // The UI can retry the sign-out request.
  }
}
