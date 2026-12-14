import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router';
import { canonicalEventPath, isCanonicalEventPath, isHomePath } from '../shared/return-to.ts';
import { isEventDraft, type EventDraft } from '../shared/event-drafts.ts';
import { EventDuplicate } from './event-duplicate.tsx';
import { EventDraftForm } from './event-draft-form.tsx';
import { EventMenuManager, isOrganizerMenu } from './event-menu-manager.tsx';
import type { OrganizerMenu } from '../shared/event-menu.ts';

type EventRoute = 'invitation' | 'event' | 'dashboard' | 'edit' | 'menu';

type EventResult =
  | { kind: 'canonical'; path: string }
  | { kind: 'event'; title: string; description: string | null; status: string; draft?: EventDraft; canManageMenu: boolean; canShare: boolean; duplicateRevision?: number }
  | { kind: 'menu'; menu: OrganizerMenu }
  | { kind: 'unavailable' | 'failed' }
  | { kind: 'session' };

type EventAccessProps = { route: EventRoute; csrfToken: string; refreshSession: () => void };

async function requestEvent(route: EventRoute, segment: string, csrfToken: string): Promise<EventResult> {
  const id = encodeURIComponent(segment);
  try {
    const response = route === 'invitation'
      ? await fetch('/api/events/share/' + id + '/access', {
        method: 'POST',
        headers: { 'X-CSRF-Token': csrfToken },
        cache: 'no-store',
        redirect: 'error',
        referrerPolicy: 'origin',
      })
      : await fetch('/api/events/' + id + (route === 'dashboard' || route === 'menu' ? '/' + route : ''), {
        cache: 'no-store',
        redirect: 'error',
      });
    if (response.status === 401) return { kind: 'session' };
    if (response.status === 404) return { kind: 'unavailable' };
    if (!response.ok) return { kind: 'failed' };

    const { data } = await response.json();
    if (route === 'invitation' && isCanonicalEventPath(data?.canonicalPath)) {
      return { kind: 'canonical', path: data.canonicalPath };
    }
    if (route === 'menu') return isOrganizerMenu(data) ? { kind: 'menu', menu: data } : { kind: 'unavailable' };
    if ((route === 'event' || route === 'edit') && typeof data?.title === 'string' && typeof data.effectiveStatus === 'string') {
      const draft = isEventDraft(data) ? data : undefined;
      if (route === 'edit' && !draft) return { kind: 'unavailable' };
      const organizerActions = data.viewerRole === 'organizer' && Array.isArray(data.allowedActions) ? data.allowedActions : [];
      return {
        kind: 'event',
        title: data.title,
        description: typeof data.description === 'string' ? data.description : null,
        status: data.effectiveStatus,
        draft,
        canShare: data.canShare === true,
        canManageMenu: organizerActions.includes('manageRestaurantMenu'),
        duplicateRevision: organizerActions.includes('duplicate') && Number.isSafeInteger(data.revision) && data.revision >= 0
          ? data.revision : undefined,
      };
    }
  } catch {
    // Keep network and response details out of the access screen.
  }
  return { kind: 'failed' };
}

function EventHomeLink({ secondary = false }: { secondary?: boolean }) {
  const { state } = useLocation();
  const homePath: unknown = state?.homePath;
  return <Link className={secondary ? 'home-action' : 'access-action'} to={isHomePath(homePath) ? homePath : '/'}>กลับไปหน้านัดหมายของฉัน</Link>;
}

export function UnavailableEvent() {
  return (
    <section className="access-panel" aria-labelledby="event-access-title">
      <h1 id="event-access-title">เปิดนัดหมายไม่ได้</h1>
      <p className="access-notice">ไม่สามารถเปิดนัดหมายนี้ได้ กรุณาขอลิงก์ใหม่จากผู้จัด</p>
      <EventHomeLink />
    </section>
  );
}

function EventRequest({ route, segment, csrfToken, refreshSession }: EventAccessProps & { segment: string }) {
  const [result, setResult] = useState<Exclude<EventResult, { kind: 'session' }> | null>(null);
  const pending = useRef<Promise<EventResult> | null>(null);
  const { pathname, search, hash, state } = useLocation();
  const [copyRecovered] = useState(() => state?.copyRecovered === true);
  const title = useRef<HTMLHeadingElement>(null);
  const navigate = useNavigate();

  useEffect(() => {
    if (result?.kind !== 'event' || state?.copyRecovered !== true) return;
    title.current?.focus();
    void navigate(pathname + search + hash, { replace: true, state: { ...state, copyRecovered: false } });
  }, [hash, navigate, pathname, result, search, state]);

  useEffect(() => {
    pending.current ??= requestEvent(route, segment, csrfToken);
    let active = true;
    void pending.current.then((next) => {
      if (!active) return;
      if (next.kind === 'session') refreshSession();
      else setResult(next);
    });
    return () => { active = false; };
  }, [route, segment, csrfToken, refreshSession]);

  if (!result) {
    return <section className="access-panel"><p role="status">กำลังเปิดนัดหมาย</p></section>;
  }
  if (result.kind === 'canonical') return <Navigate to={result.path} replace />;
  if (result.kind === 'unavailable') return <UnavailableEvent />;
  if (result.kind === 'menu') return (
    <EventMenuManager initialMenu={result.menu} eventPath={canonicalEventPath(segment)}
      csrfToken={csrfToken} refreshSession={refreshSession} />
  );
  if (result.kind === 'event') {
    if (route === 'edit' && result.draft) {
      return <EventDraftForm draft={result.draft} csrfToken={csrfToken} refreshSession={refreshSession} />;
    }
    return (
      <section className="access-panel" aria-labelledby="event-title">
        {result.status === 'DRAFT' && <p className="home-status">ฉบับร่าง</p>}
        <h1 id="event-title" ref={title} tabIndex={copyRecovered ? -1 : undefined}>{result.title}</h1>
        {copyRecovered && <p role="status">เปิดสำเนานัดหมายแล้ว</p>}
        {state?.draftSaved === true && <p role="status">บันทึกแบบร่างแล้ว</p>}
        {result.status === 'CANCELLED' && <p className="access-notice">นัดหมายถูกยกเลิก · ดูประวัติเท่านั้น</p>}
        {result.status === 'COMPLETED' && <p className="access-notice">นัดหมายเสร็จสิ้น · ดูประวัติเท่านั้น</p>}
        {result.description && <p>{result.description}</p>}
        {result.draft || result.canManageMenu || result.canShare ? (
          <div className="draft-actions">
            {result.draft && <Link className="access-action" to={result.draft.canonicalPath + '/preview'}
              state={{ homePath: state?.homePath }}>ตรวจสอบก่อนเผยแพร่</Link>}
            {result.draft && <Link className="home-action" to={result.draft.canonicalPath + '/edit'}
              state={{ homePath: state?.homePath }}>แก้ไขแบบร่าง</Link>}
            {result.canShare && <Link className="access-action" to={canonicalEventPath(segment) + '/share'}
              state={{ homePath: state?.homePath }}>แชร์ลิงก์เชิญ</Link>}
            {result.canManageMenu && <Link className="home-action" to={canonicalEventPath(segment) + '/menu'}
              state={{ homePath: state?.homePath }}>จัดการร้านอาหารและเมนู</Link>}
            <EventHomeLink secondary />
          </div>
        ) : <EventHomeLink />}
        {result.duplicateRevision !== undefined && (
          <EventDuplicate eventPath={canonicalEventPath(segment)} revision={result.duplicateRevision}
            csrfToken={csrfToken} refreshSession={refreshSession} />
        )}
      </section>
    );
  }
  return (
    <section className="access-panel" aria-labelledby="event-access-title">
      <h1 id="event-access-title">เปิดนัดหมายไม่สำเร็จ</h1>
      <button type="button" onClick={() => window.location.reload()}>ลองอีกครั้ง</button>
      <EventHomeLink />
    </section>
  );
}

export function EventAccess(props: EventAccessProps) {
  const { segment } = useParams();
  if (!segment || !/^[A-Za-z0-9_-]{1,256}$/.test(segment)) return <UnavailableEvent />;
  return <EventRequest {...props} key={props.route + ':' + segment} segment={segment} />;
}
