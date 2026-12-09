import { type ReactNode, useEffect, useRef, useState } from 'react';
import { checkLineAccess, type LineAccess, startLineSignIn } from './line-access.ts';

export function AccessGate({ children }: { children: ReactNode }) {
  const [attempt, setAttempt] = useState(0);
  const [screen, setScreen] = useState<LineAccess | { kind: 'loading' }>({ kind: 'loading' });
  const pending = useRef<{ attempt: number; result: Promise<LineAccess> } | null>(null);

  useEffect(() => {
    if (pending.current?.attempt !== attempt) {
      pending.current = { attempt, result: checkLineAccess() };
    }
    let active = true;
    void pending.current.result.then((result) => {
      if (!active) return;
      if (result.kind === 'verified') {
        window.history.replaceState(window.history.state, '', result.returnTo);
      }
      setScreen(result);
    });
    return () => { active = false; };
  }, [attempt]);

  if (screen.kind === 'verified') return children;

  function signIn(returnTo: string, renew = false) {
    setScreen({ kind: 'loading' });
    try {
      startLineSignIn(returnTo, renew);
    } catch {
      setScreen({ kind: 'failed' });
    }
  }

  function retrySignIn() {
    if (screen.kind !== 'failed') return;
    if (screen.retry?.kind === 'reload') {
      window.location.replace(screen.retry.returnTo);
      return;
    }
    if (screen.retry?.kind === 'login') {
      signIn(screen.retry.returnTo, true);
      return;
    }
    setScreen({ kind: 'loading' });
    setAttempt(attempt + 1);
  }

  let title = 'กำลังเข้าสู่ระบบด้วย LINE';
  if (screen.kind === 'sign-in') title = 'เข้าสู่ระบบด้วย LINE';
  if (screen.kind === 'failed') title = 'เข้าสู่ระบบไม่สำเร็จ';

  return (
    <>
      <header className="access-header"><div className="access-shell">Gathering</div></header>
      <main className="access-shell">
        <section className="access-panel" aria-labelledby="access-title">
          <h1 id="access-title">{title}</h1>
          {screen.kind === 'loading' && <p role="status">กำลังเชื่อมต่อกับ LINE</p>}
          {screen.kind === 'sign-in' && (
            <>
              <p>{screen.returnTo === '/' ? 'ใช้บัญชี LINE เพื่อดูนัดหมายของคุณ' : 'ใช้บัญชี LINE เพื่อเปิดนัดหมายที่ผู้จัดแชร์ให้คุณ'}</p>
              <button type="button" onClick={() => signIn(screen.returnTo)}>เข้าสู่ระบบด้วย LINE</button>
            </>
          )}
          {screen.kind === 'failed' && (
            <>
              <p className="access-notice" role="alert">หากคุณยกเลิกการอนุญาต หรือการเชื่อมต่อขัดข้อง โปรดลองเข้าสู่ระบบอีกครั้ง</p>
              <button type="button" onClick={retrySignIn}>ลองเข้าสู่ระบบอีกครั้ง</button>
            </>
          )}
        </section>
      </main>
    </>
  );
}
