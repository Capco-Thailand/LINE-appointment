import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { lifecycleStatusLabels } from '../shared/event-display.ts';
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router';
import { canonicalEventPath, isCanonicalEventPath } from '../shared/return-to.ts';
import { isEventDraft, type EventDraft } from '../shared/event-drafts.ts';
import { EventDuplicate } from './event-duplicate.tsx';
import { EventHeader, EventViewNavigation, eventHomePath, type EventFacts } from './event-header.tsx';
import { EventDashboardView } from './event-dashboard.tsx';
import { EventRsvp, type SnapshotAcceptance } from './event-rsvp.tsx';
import type { OwnResponseView } from '../shared/event-response.ts';
import type { EventStatus } from '../shared/my-events.ts';
import { EventDraftForm } from './event-draft-form.tsx';
import { EventMenuManager, isOrganizerMenu } from './event-menu-manager.tsx';
import { EventManagement, isManagedEvent, type ManagedEvent } from './event-management.tsx';
import { readEventSnapshot, type EventSnapshot } from './event-time.ts';
import { useVisibleProductEvent } from './product-analytics.ts';
import type { OrganizerMenu } from '../shared/event-menu.ts';

type EventRoute = 'invitation' | 'event' | 'dashboard' | 'edit' | 'menu' | 'manage';

type EventResult =
  | { kind: 'canonical'; path: string }
  | ({ kind: 'event'; status: EventStatus; revision: number; snapshot: EventSnapshot; locationName?: string | null; draft?: EventDraft; management?: ManagedEvent; canManageMenu: boolean; canShare: boolean; duplicateRevision?: number } & Omit<EventFacts, 'effectiveStatus' | 'locationName'>)
  | { kind: 'menu'; menu: OrganizerMenu }
  | { kind: 'unavailable' | 'failed' }
  | { kind: 'session' };

type VisibleEventResult = Exclude<EventResult, { kind: 'session' }>;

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
      : await fetch('/api/events/' + id + (route === 'menu' ? '/' + route : ''), {
        cache: 'no-store',
        redirect: 'error',
      });
    if (response.status === 401) return { kind: 'session' };
    if (response.status === 403 || response.status === 404) return { kind: 'unavailable' };
    if (!response.ok) return { kind: 'failed' };

    const snapshot = readEventSnapshot(response);
    const { data } = await response.json();
    if (route === 'invitation' && isCanonicalEventPath(data?.canonicalPath)) {
      return { kind: 'canonical', path: data.canonicalPath };
    }
    if (route === 'menu') return isOrganizerMenu(data) ? { kind: 'menu', menu: data } : { kind: 'unavailable' };
    if ((route === 'event' || route === 'edit' || route === 'manage') && typeof data?.title === 'string'
      && typeof data.effectiveStatus === 'string' && Object.hasOwn(lifecycleStatusLabels, data.effectiveStatus)
      && Number.isSafeInteger(data.revision)) {
      const draft = isEventDraft(data) ? data : undefined;
      const management = isManagedEvent(data) ? data : undefined;
      if ((route === 'edit' && !draft) || (route === 'manage' && !management)) return { kind: 'unavailable' };
      const organizerActions = data.viewerRole === 'organizer' && Array.isArray(data.allowedActions) ? data.allowedActions : [];
      const hasLocation = typeof data.locationName === 'string' || data.locationName === null;
      const locationName = typeof data.locationName === 'string' ? data.locationName.trim() : null;
      const locationUrl = typeof data.locationUrl === 'string' ? data.locationUrl : null;
      return {
        kind: 'event',
        title: data.title,
        description: typeof data.description === 'string' ? data.description : null,
        eventDateTime: typeof data.eventDateTime === 'string' ? data.eventDateTime : null,
        locationName: hasLocation ? locationName || locationUrl : undefined,
        restaurantName: typeof data.restaurantName === 'string' ? data.restaurantName : null,
        status: data.effectiveStatus,
        revision: data.revision,
        responseDeadline: typeof data.responseDeadline === 'string' ? data.responseDeadline : null,
        snapshot,
        draft,
        management,
        canShare: data.canShare === true,
        canManageMenu: organizerActions.includes('manageRestaurantMenu'),
        duplicateRevision: organizerActions.includes('duplicate') && data.revision >= 0
          ? data.revision : undefined,
      };
    }
  } catch {
    // Keep network and response details out of the access screen.
  }
  return { kind: 'failed' };
}

function EventHomeLink({ secondary = false, status }: { secondary?: boolean; status?: EventStatus }) {
  const { state } = useLocation();
  return <Link className={secondary ? 'home-action' : 'access-action'} to={eventHomePath(state?.homePath, status)}>กลับไปหน้านัดหมายของฉัน</Link>;
}

export function UnavailableEvent() {
  const heading = useRef<HTMLHeadingElement>(null);

  useLayoutEffect(() => { heading.current?.focus(); }, []);

  return (
    <section className="access-panel" aria-labelledby="event-access-title">
      <h1 id="event-access-title" ref={heading} tabIndex={-1}>เปิดนัดหมายไม่ได้</h1>
      <p className="access-notice">ไม่สามารถเปิดนัดหมายนี้ได้ กรุณาขอลิงก์ใหม่จากผู้จัด</p>
      <EventHomeLink />
    </section>
  );
}

function EventRequest({ route, segment, csrfToken, refreshSession }: EventAccessProps & { segment: string }) {
  const [result, setResult] = useState<VisibleEventResult | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [retrying, setRetrying] = useState(false);
  const retryButton = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  const resultRegion = useRef<HTMLDivElement>(null);
  const latest = useRef<VisibleEventResult | null>(null);
  const pending = useRef<Promise<EventResult> | null>(null);
  const { pathname, search, hash, state } = useLocation();
  const [copyRecovered] = useState(() => state?.copyRecovered === true);
  const title = useRef<HTMLHeadingElement>(null);
  const navigate = useNavigate();
  useVisibleProductEvent('event_opened', route === 'event' && result?.kind === 'event');

  useLayoutEffect(() => () => { latest.current = null; }, []);

  const acceptResult = useCallback((next: VisibleEventResult) => {
    const current = latest.current;
    if (current?.kind === 'event' && next.kind === 'event') {
      const currentTime = current.snapshot?.serverTime ?? 0;
      const nextTime = next.snapshot?.serverTime ?? 0;
      if (next.revision < current.revision || (next.revision === current.revision && nextTime < currentTime)) return false;
    }
    latest.current = next;
    setResult(next);
    return true;
  }, []);

  const acceptResponseSnapshot = useCallback(async (view: OwnResponseView, snapshot: EventSnapshot): Promise<SnapshotAcceptance> => {
    const current = latest.current;
    if (current?.kind !== 'event') return 'blocked';
    if (view.revision < current.revision) return 'retry';
    if (view.revision === current.revision) {
      if ((snapshot?.serverTime ?? 0) < (current.snapshot?.serverTime ?? 0)) return 'retry';
      if (view.effectiveStatus === current.status && view.responseDeadline === current.responseDeadline) return 'accepted';
    }

    const next = await requestEvent('event', segment, csrfToken);
    if (latest.current?.kind !== 'event') return 'blocked';
    if (next.kind === 'session') {
      refreshSession();
      return 'blocked';
    }
    if (next.kind === 'unavailable') {
      acceptResult(next);
      return 'blocked';
    }
    if (next.kind !== 'event') return 'blocked';
    if (next.revision < view.revision) return 'retry';
    acceptResult(next);
    const canonical = latest.current;
    return canonical.revision === view.revision && canonical.status === view.effectiveStatus
      && canonical.responseDeadline === view.responseDeadline ? 'accepted' : 'retry';
  }, [acceptResult, csrfToken, refreshSession, segment]);

  const reportUnavailable = useCallback(() => { acceptResult({ kind: 'unavailable' }); }, [acceptResult]);

  useEffect(() => {
    if (result?.kind !== 'event' || state?.copyRecovered !== true) return;
    title.current?.focus();
    void navigate(pathname + search + hash, { replace: true, state: { ...state, copyRecovered: false } });
  }, [hash, navigate, pathname, result, search, state]);

  useLayoutEffect(() => {
    if (!result || result.kind === 'failed' || !restoreFocus.current) return;
    const heading = resultRegion.current?.querySelector('h1');
    if (heading) {
      restoreFocus.current = false;
      heading.tabIndex = -1;
      heading.focus();
    }
  }, [result]);

  useEffect(() => {
    pending.current ??= requestEvent(route, segment, csrfToken);
    let active = true;
    void pending.current.then((next) => {
      if (!active) return;
      if (next.kind === 'session') refreshSession();
      else {
        restoreFocus.current = next.kind !== 'failed' && (retryButton.current === document.activeElement || state?.focusEventHeading === true);
        acceptResult(next);
        setRetrying(false);
      }
    });
    return () => { active = false; };
  }, [route, segment, csrfToken, refreshSession, acceptResult, attempt, state?.focusEventHeading]);

  useEffect(() => {
    if ((route !== 'event' && route !== 'manage') || result?.kind !== 'event'
      || result.status !== 'PUBLISHED' || !result.responseDeadline) return;
    const deadline = Date.parse(result.responseDeadline);
    if (!Number.isFinite(deadline)) return;
    let active = true;
    let timer: number;
    async function refreshStatus() {
      const next = await requestEvent(route, segment, csrfToken);
      if (!active) return;
      if (next.kind === 'session') refreshSession();
      else if (next.kind === 'event' || next.kind === 'unavailable') acceptResult(next);
      else timer = window.setTimeout(() => void refreshStatus(), 5000);
    }
    const remaining = result.snapshot
      ? deadline - result.snapshot.serverTime - (performance.now() - result.snapshot.receivedAt)
      : 1000;
    timer = window.setTimeout(() => void refreshStatus(), Math.min(2_147_000_000, Math.max(0, remaining)));
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [result, route, segment, csrfToken, refreshSession, acceptResult]);

  if (!result) {
    return <section className="access-panel"><p role="status">กำลังเปิดนัดหมาย</p></section>;
  }
  if (result.kind === 'canonical') return <Navigate to={result.path} replace state={{ focusEventHeading: restoreFocus.current }} />;
  if (result.kind === 'unavailable') return <div ref={resultRegion}><UnavailableEvent /></div>;
  if (result.kind === 'menu') return (
    <div ref={resultRegion}><EventMenuManager initialMenu={result.menu} eventPath={canonicalEventPath(segment)}
      csrfToken={csrfToken} refreshSession={refreshSession} /></div>
  );
  if (result.kind === 'event') {
    if (route === 'manage' && result.management) {
      return <div ref={resultRegion}><EventManagement event={result.management} eventPath={canonicalEventPath(segment)}
        csrfToken={csrfToken} refreshSession={refreshSession} acceptEvent={(event, snapshot) => {
          const current = latest.current;
          return current?.kind === 'event' && acceptResult({
            ...current, title: event.title, description: event.description, status: event.effectiveStatus,
            responseDeadline: event.responseDeadline, revision: event.revision, management: event, snapshot,
          });
        }} /></div>;
    }
    if (route === 'edit' && result.draft) {
      return <div ref={resultRegion}><EventDraftForm draft={result.draft} csrfToken={csrfToken} refreshSession={refreshSession} /></div>;
    }
    const eventPath = canonicalEventPath(segment);
    const homePath = eventHomePath(state?.homePath, result.status);
    const organizerActions = result.management || result.draft || result.canManageMenu || result.canShare;
    const actions = (
      <>
        {organizerActions ? (
          <div className="draft-actions">
            {result.draft && <Link className="access-action" to={eventPath + '/preview'}
              state={{ homePath }}>ตรวจสอบก่อนเผยแพร่</Link>}
            {result.draft && <Link className="home-action" to={eventPath + '/edit'}
              state={{ homePath }}>แก้ไขแบบร่าง</Link>}
            {result.canShare && <Link className="home-action home-primary"
              to={eventPath + '/share'} state={{ homePath }}>แชร์ลิงก์เชิญ</Link>}
            {result.canManageMenu && <Link className="home-action" to={eventPath + '/menu'}
              state={{ homePath }}>จัดการร้านอาหารและเมนู</Link>}
            {result.management && <Link className="home-action" to={eventPath + '/manage'}
              state={{ homePath }}>จัดการสถานะนัดหมาย</Link>}
            <EventHomeLink status={result.status} secondary />
          </div>
        ) : <EventHomeLink status={result.status} secondary />}
        {result.duplicateRevision !== undefined && (
          <EventDuplicate eventPath={eventPath} revision={result.duplicateRevision}
            csrfToken={csrfToken} refreshSession={refreshSession} />
        )}
      </>
    );
    if (result.status === 'DRAFT') return (
      <div ref={resultRegion}><section className="access-panel" aria-labelledby="event-title">
        <p className="home-status" data-status="DRAFT">{lifecycleStatusLabels.DRAFT}</p>
        <h1 id="event-title" ref={title} tabIndex={copyRecovered ? -1 : undefined}>{result.title}</h1>
        {copyRecovered && <p role="status">เปิดสำเนานัดหมายแล้ว</p>}
        {state?.draftSaved === true && <p role="status">บันทึกแบบร่างแล้ว</p>}
        {result.description && <p>{result.description}</p>}
        <Link className="home-action" to={eventPath + '/dashboard'} state={{ homePath }}>ใครไปบ้าง</Link>
        {actions}
      </section></div>
    );
    return (
      <div ref={resultRegion} className="dashboard-stack">
        <EventRsvp eventId={segment} eventStatus={result.status} csrfToken={csrfToken}
          refreshSession={refreshSession} onUnavailable={reportUnavailable} acceptSnapshot={acceptResponseSnapshot}
          renderHeader={(response, refresh) => (
            <>
              <EventHeader titleRef={title} facts={{
                ...result,
                effectiveStatus: result.status,
                locationName: response?.revision === result.revision || result.locationName === undefined
                  ? response?.locationName ?? null : result.locationName,
              }} refresh={refresh} />
              <EventViewNavigation eventPath={eventPath} homePath={homePath} view="response" />
            </>
          )} />
        {copyRecovered && <p role="status">เปิดสำเนานัดหมายแล้ว</p>}
        {state?.draftSaved === true && <p role="status">บันทึกแบบร่างแล้ว</p>}
        <div className="dashboard-actions">{actions}</div>
      </div>
    );
  }
  return (
    <section className="access-panel" aria-labelledby="event-access-title">
      <h1 id="event-access-title">เปิดนัดหมายไม่สำเร็จ</h1>
      {retrying
        ? <p role="status">กำลังเปิดนัดหมาย</p>
        : <p className="access-notice" role="alert">ตรวจสอบการเชื่อมต่อแล้วลองอีกครั้ง</p>}
      <button type="button" ref={retryButton} aria-disabled={retrying || undefined} onClick={() => {
        if (retrying) return;
        pending.current = null;
        setRetrying(true);
        setAttempt((count) => count + 1);
      }}>ลองอีกครั้ง</button>
      <EventHomeLink />
    </section>
  );
}

export function EventAccess(props: EventAccessProps) {
  const { segment } = useParams();
  if (!segment || !/^[A-Za-z0-9_-]{1,256}$/.test(segment)) return <UnavailableEvent />;
  if (props.route === 'dashboard') return (
    <EventDashboardView key={segment} eventId={segment} refreshSession={props.refreshSession} unavailable={<UnavailableEvent />} />
  );
  return <EventRequest {...props} key={props.route + ':' + segment} segment={segment} />;
}
