import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useParams } from 'react-router';
import { isCanonicalEventPath, isHomePath } from '../shared/return-to.ts';

type EventRoute = 'invitation' | 'event' | 'dashboard';

type EventResult =
  | { kind: 'canonical'; path: string }
  | { kind: 'event'; title: string; description: string | null; status: string }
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
      : await fetch('/api/events/' + id + (route === 'dashboard' ? '/dashboard' : ''), {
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
    if (route === 'event' && typeof data?.title === 'string' && typeof data.effectiveStatus === 'string') {
      return {
        kind: 'event',
        title: data.title,
        description: typeof data.description === 'string' ? data.description : null,
        status: data.effectiveStatus,
      };
    }
  } catch {
    // Keep network and response details out of the access screen.
  }
  return { kind: 'failed' };
}

function EventHomeLink() {
  const { state } = useLocation();
  const homePath: unknown = state?.homePath;
  return <Link className="access-action" to={isHomePath(homePath) ? homePath : '/'}>กลับไปหน้านัดหมายของฉัน</Link>;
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
  if (result.kind === 'event') {
    return (
      <section className="access-panel" aria-labelledby="event-title">
        <h1 id="event-title">{result.title}</h1>
        {result.status === 'CANCELLED' && <p className="access-notice">นัดหมายถูกยกเลิก · ดูประวัติเท่านั้น</p>}
        {result.status === 'COMPLETED' && <p className="access-notice">นัดหมายเสร็จสิ้น · ดูประวัติเท่านั้น</p>}
        {result.description && <p>{result.description}</p>}
        <EventHomeLink />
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
