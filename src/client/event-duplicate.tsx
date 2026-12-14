import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { isEventDraft } from '../shared/event-drafts.ts';
import { isCanonicalEventPath, isHomePath } from '../shared/return-to.ts';

type Props = {
  eventPath: string;
  revision: number;
  csrfToken: string;
  refreshSession: () => void;
};

type Attempt = { key: string; revision: number };
type Issue = { kind: 'retry' | 'reload' | 'session'; message: string };

function readAttempt(storageKey: string): Attempt | undefined {
  try {
    const saved = sessionStorage.getItem(storageKey);
    if (!saved) return;
    const attempt: Partial<Attempt> = JSON.parse(saved);
    if (typeof attempt?.key === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(attempt.key)
      && typeof attempt.revision === 'number' && Number.isSafeInteger(attempt.revision) && attempt.revision >= 0) {
      return { key: attempt.key, revision: attempt.revision };
    }
  } catch {
    // The current screen can still retry if browser storage is unavailable.
  }
}

export function EventDuplicate({ eventPath, revision, csrfToken, refreshSession }: Props) {
  const storageKey = 'gathering:duplicate:' + eventPath;
  const [attempt, setAttempt] = useState(() => readAttempt(storageKey));
  const [issue, setIssue] = useState<Issue>();
  const [busy, setBusy] = useState(false);
  const active = useRef<AbortController | null>(null);
  const alert = useRef<HTMLParagraphElement>(null);
  const { state } = useLocation();
  const navigate = useNavigate();

  useEffect(() => () => {
    const request = active.current;
    active.current = null;
    request?.abort();
  }, []);
  useEffect(() => {
    if (issue) alert.current?.focus();
  }, [issue]);

  function remember(next?: Attempt) {
    setAttempt(next);
    try {
      if (next) sessionStorage.setItem(storageKey, JSON.stringify(next));
      else sessionStorage.removeItem(storageKey);
    } catch {
      // The in-memory attempt remains available while this screen is open.
    }
  }

  async function duplicate() {
    if (active.current) return;
    const current = attempt ?? { key: crypto.randomUUID(), revision };
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setIssue(undefined);
    remember(current);
    const timeout = window.setTimeout(() => controller.abort(), 10_000);

    try {
      const response = await fetch('/api' + eventPath + '/duplicate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken,
          'Idempotency-Key': current.key,
        },
        body: JSON.stringify({ expectedRevision: current.revision }),
        cache: 'no-store',
        redirect: 'error',
        referrerPolicy: 'origin',
        signal: controller.signal,
      });
      if (active.current !== controller) return;
      if (response.status === 401) {
        refreshSession();
        return;
      }
      const { data, error } = await response.json();
      if (active.current !== controller) return;
      if (response.ok && data?.viewerRole === 'organizer'
        && isCanonicalEventPath(data.canonicalPath) && data.canonicalPath !== eventPath) {
        const homePath = isHomePath(state?.homePath) ? state.homePath : '/';
        const copiedDraft = isEventDraft(data);
        remember();
        void navigate(data.canonicalPath + (copiedDraft ? '/edit' : ''), {
          state: { homePath, copiedDraft, copyRecovered: !copiedDraft },
        });
        return;
      }
      if (error?.code === 'INVALID_CSRF') {
        setIssue({ kind: 'session', message: 'กรุณารีเฟรชการเข้าสู่ระบบก่อนทำสำเนาอีกครั้ง' });
        return;
      }
      if (error?.code === 'STALE_REVISION') {
        remember();
        setIssue({ kind: 'reload', message: 'นัดหมายถูกแก้ไขแล้ว กรุณาตรวจสอบข้อมูลล่าสุดก่อนทำสำเนาอีกครั้ง' });
        return;
      }
      if (response.status === 403 || response.status === 404 || error?.code === 'IDEMPOTENCY_CONFLICT') {
        remember();
        setIssue({ kind: 'reload', message: 'ทำสำเนานัดหมายไม่ได้ กรุณาโหลดข้อมูลล่าสุด' });
        return;
      }
      throw new Error('Copy request failed');
    } catch {
      if (active.current === controller) {
        setIssue({ kind: 'retry', message: 'ทำสำเนานัดหมายไม่สำเร็จ กรุณาลองอีกครั้ง' });
      }
    } finally {
      window.clearTimeout(timeout);
      if (active.current === controller) {
        active.current = null;
        setBusy(false);
      }
    }
  }

  return (
    <section className="duplicate-event home-stack" aria-labelledby="duplicate-title">
      <h2 id="duplicate-title">ทำสำเนาเป็นแบบร่างใหม่</h2>
      <p id="duplicate-effect">สำเนาเก็บข้อมูลร้าน เมนู และการตั้งค่าที่อนุญาต วันนัด กำหนดตอบรับ ลิงก์เชิญ และข้อมูลผู้ร่วมงานของรายการเดิมจะไม่ติดไปด้วย</p>
      {issue && <p ref={alert} role="alert" tabIndex={-1} className="access-notice">{issue.message}</p>}
      {busy && <p role="status">กำลังทำสำเนานัดหมาย</p>}
      <div className="draft-actions">
        {issue?.kind === 'reload' ? (
          <button type="button" onClick={() => window.location.reload()}>โหลดข้อมูลล่าสุด</button>
        ) : issue?.kind === 'session' ? (
          <button type="button" onClick={refreshSession}>รีเฟรชการเข้าสู่ระบบ</button>
        ) : (
          <button type="button" aria-describedby="duplicate-effect" disabled={busy} onClick={() => void duplicate()}>
            {attempt && !busy ? 'ลองทำสำเนาอีกครั้ง' : 'ทำสำเนานัดหมาย'}
          </button>
        )}
      </div>
    </section>
  );
}
