import { createContext, type ReactNode, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { BrowserRouter } from 'react-router';
import mascot from '../../design/assets/ui05/mascot.png';
import { isOrganizerEditorPath, isHomePath } from '../shared/return-to.ts';
import { checkLineAccess, type LineAccess, signOut, startLineSignIn } from './line-access.ts';

const RsvpTheme = createContext<((active: boolean) => void) | null>(null);

export function useRsvpTheme(active: boolean) {
  const setRsvp = useContext(RsvpTheme);

  useLayoutEffect(() => {
    if (!active || !setRsvp) return;
    setRsvp(true);
    return () => setRsvp(false);
  }, [active, setRsvp]);
}

function updateLocation(access: LineAccess) {
  if (access.kind === 'verified') {
    window.history.replaceState(window.history.state, '', access.returnTo);
  }
}

export function AccessGate({ children }: { children: (csrfToken: string, refreshSession: () => void) => ReactNode }) {
  const [attempt, setAttempt] = useState(0);
  const [screen, setScreen] = useState<LineAccess | { kind: 'loading' }>({ kind: 'loading' });
  const [endingSession, setEndingSession] = useState(false);
  const [signOutFailed, setSignOutFailed] = useState(false);
  const pending = useRef<Promise<LineAccess> | null>(null);
  const retryButton = useRef<HTMLButtonElement>(null);
  const interactiveSignIn = useRef(false);

  useEffect(() => {
    pending.current ??= checkLineAccess();
    let active = true;
    void pending.current.then((result) => {
      if (!active) return;
      pending.current = null;
      updateLocation(result);
      setScreen(result);
    });
    return () => { active = false; };
  }, [attempt]);

  useEffect(() => {
    if (!interactiveSignIn.current || screen.kind === 'loading') return;
    if (screen.kind === 'failed') retryButton.current?.focus();
    interactiveSignIn.current = false;
  }, [screen]);

  const refreshSession = useCallback(() => {
    setScreen({ kind: 'loading' });
    setAttempt((current) => current + 1);
  }, []);

  async function endSession(csrfToken: string) {
    setEndingSession(true);
    setSignOutFailed(false);
    const result = await signOut(csrfToken);
    if (result) setScreen(result);
    else setSignOutFailed(true);
    setEndingSession(false);
  }

  if (screen.kind === 'verified') {
    return (
      <BrowserRouter>
        <SignedInShell endingSession={endingSession} signOutFailed={signOutFailed}
          onSignOut={() => void endSession(screen.csrfToken)}>
          {children(screen.csrfToken, refreshSession)}
        </SignedInShell>
      </BrowserRouter>
    );
  }

  async function signIn(returnTo: string, renew = false) {
    interactiveSignIn.current = true;
    setScreen({ kind: 'loading' });
    const result = await startLineSignIn(returnTo, renew);
    if (result) {
      updateLocation(result);
      setScreen(result);
    }
  }

  function retrySignIn() {
    if (screen.kind !== 'failed') return;
    if (screen.retry?.kind === 'reload') {
      window.location.replace(screen.retry.returnTo);
      return;
    }
    if (screen.retry?.kind === 'sign-in') {
      void signIn(screen.retry.returnTo, screen.retry.renew);
      return;
    }
    setScreen({ kind: 'loading' });
    interactiveSignIn.current = true;
    setAttempt(attempt + 1);
  }

  let title = 'กำลังตรวจสอบการเข้าสู่ระบบ';
  if (screen.kind === 'sign-in') title = 'เข้าสู่ระบบด้วย LINE';
  if (screen.kind === 'failed') title = 'เข้าสู่ระบบไม่สำเร็จ';
  if (screen.kind === 'expired') title = 'กรุณาเข้าสู่ระบบอีกครั้ง';
  if (screen.kind === 'signed-out') title = 'ออกจากระบบแล้ว';

  return (
    <>
      <header className="access-header"><div className="access-shell">Gathering</div></header>
      <main className="access-shell">
        <section className="access-panel" aria-labelledby="access-title">
          <h1 id="access-title">{title}</h1>
          {screen.kind === 'loading' && <p role="status">กรุณารอสักครู่</p>}
          {screen.kind === 'sign-in' && (
            <>
              <p>{isOrganizerEditorPath(screen.returnTo) || isHomePath(screen.returnTo) ? 'ใช้บัญชี LINE เพื่อดูนัดหมายของคุณ' : 'ใช้บัญชี LINE เพื่อเปิดนัดหมายที่ผู้จัดแชร์ให้คุณ'}</p>
              <button type="button" onClick={() => void signIn(screen.returnTo)}>เข้าสู่ระบบด้วย LINE</button>
            </>
          )}
          {screen.kind === 'expired' && (
            <>
              <p className="access-notice" role="alert">เซสชันหมดอายุ เข้าสู่ระบบอีกครั้งเพื่อใช้งานต่อ</p>
              <button type="button" onClick={() => void signIn(screen.returnTo)}>เข้าสู่ระบบอีกครั้ง</button>
            </>
          )}
          {screen.kind === 'signed-out' && (
            <>
              <p>เข้าสู่ระบบอีกครั้งเพื่อดูนัดหมายของคุณ</p>
              <button type="button" onClick={() => void signIn(screen.returnTo)}>เข้าสู่ระบบด้วย LINE</button>
            </>
          )}
          {screen.kind === 'failed' && (
            <>
              <p className="access-notice" role="alert">
                {screen.reopenLine
                  ? 'หากยังเข้าสู่ระบบไม่ได้ ให้ปิดหน้านี้แล้วเปิดใหม่จาก LINE'
                  : 'หากคุณยกเลิกการอนุญาต หรือการเชื่อมต่อขัดข้อง โปรดลองเข้าสู่ระบบอีกครั้ง'}
              </p>
              <button type="button" ref={retryButton} onClick={retrySignIn}>ลองเข้าสู่ระบบอีกครั้ง</button>
            </>
          )}
        </section>
      </main>
    </>
  );
}

function SignedInShell({ children, endingSession, signOutFailed, onSignOut }: {
  children: ReactNode;
  endingSession: boolean;
  signOutFailed: boolean;
  onSignOut: () => void;
}) {
  const [rsvp, setRsvp] = useState(false);

  return (
    <div className={rsvp ? 'rsvp-session' : undefined}>
      <header className="access-header">
        <div className="access-shell session-toolbar">
          {rsvp ? <span className="rsvp-brand"><img src={mascot} alt="" width={32} height={32} />มาจอย</span>
            : <span>Gathering</span>}
          <button type="button" className="session-logout" disabled={endingSession} onClick={onSignOut}>
            {endingSession ? 'กำลังออกจากระบบ' : 'ออกจากระบบ'}
          </button>
        </div>
      </header>
      {signOutFailed && <p className="access-shell" role="alert">ออกจากระบบไม่สำเร็จ กรุณาลองอีกครั้ง</p>}
      <main className="access-shell"><RsvpTheme.Provider value={setRsvp}>{children}</RsvpTheme.Provider></main>
    </div>
  );
}
