import { useLayoutEffect, useRef, type ReactNode, type Ref } from 'react';
import { Link } from 'react-router';
import refreshIcon from '../../design/assets/ui05/refresh.png';
import { lifecycleStatusLabels } from '../shared/event-display.ts';
import type { EventStatus } from '../shared/my-events.ts';
import { isHomePath } from '../shared/return-to.ts';
import { useRsvpTheme } from './access-gate.tsx';
import { formatEventTime } from './event-time.ts';

export type EventFacts = {
  title: string;
  effectiveStatus: EventStatus;
  eventDateTime: string | null;
  locationName: string | null;
  restaurantName: string | null;
  responseDeadline: string | null;
  description?: string | null;
};

export type EventRefreshState = {
  onRefresh: () => void;
  disabled: boolean;
  announcement: string;
  error?: string;
};

export function isEventHistory(status: EventStatus | undefined) {
  return status === 'COMPLETED' || status === 'CANCELLED';
}

export function eventHomePath(homePath: unknown, status?: EventStatus) {
  if (isEventHistory(status)) return '/?view=past';
  return isHomePath(homePath) ? homePath : '/';
}

export function EventRefresh({ onRefresh, disabled, showIcon }: EventRefreshState & { showIcon?: boolean }) {
  return <button type="button" className="home-action event-refresh" aria-disabled={disabled || undefined}
    aria-label="ดูข้อมูลล่าสุด" onClick={() => { if (!disabled) onRefresh(); }}>
    {showIcon ? <img src={refreshIcon} alt="" width={12} height={12} /> : 'ดูข้อมูลล่าสุด'}
  </button>;
}

export function EventRefreshFeedback({ announcement, error }: EventRefreshState) {
  return (
    <>
      <p role="status" className={announcement ? 'dashboard-muted' : 'sr-only'}>{announcement}</p>
      {error && <p role="alert" className="access-notice event-refresh-error">{error}</p>}
    </>
  );
}

export function EventHeader({ facts, refresh, titleRef }: {
  facts: EventFacts;
  refresh: EventRefreshState;
  titleRef?: Ref<HTMLHeadingElement>;
}) {
  const { title, effectiveStatus, eventDateTime, locationName, restaurantName, responseDeadline, description } = facts;
  const themed = effectiveStatus !== 'DRAFT' && Object.hasOwn(lifecycleStatusLabels, effectiveStatus);
  useRsvpTheme(themed);

  return (
    <section className="dashboard-panel dashboard-stack event-header" aria-labelledby="event-title">
      <div className="dashboard-actions event-header-toolbar">
        <p className="home-status" data-status={effectiveStatus}>
          {lifecycleStatusLabels[effectiveStatus]}{isEventHistory(effectiveStatus) && ' · ดูประวัติเท่านั้น'}
        </p>
        <EventRefresh {...refresh} showIcon={themed} />
      </div>
      <h1 id="event-title" ref={titleRef} tabIndex={-1}>{title}</h1>
      {description && <p>{description}</p>}
      {(eventDateTime || locationName || restaurantName || responseDeadline) && (
        <dl className="event-header-facts">
          {eventDateTime && <div><dt>วันเวลานัด</dt><dd><time dateTime={eventDateTime}>{formatEventTime(eventDateTime)}</time></dd></div>}
          {locationName && <div><dt>สถานที่</dt><dd>{locationName}</dd></div>}
          {restaurantName && <div><dt>ร้านอาหาร</dt><dd>{restaurantName}</dd></div>}
          {responseDeadline && <div><dt>ปิดรับคำตอบ</dt><dd><time dateTime={responseDeadline}>{formatEventTime(responseDeadline)}</time></dd></div>}
        </dl>
      )}
      <EventRefreshFeedback {...refresh} />
    </section>
  );
}

export function EventViewNavigation({ eventPath, homePath, view, children }: {
  eventPath: string;
  homePath: string;
  view: 'response' | 'attendees';
  children: ReactNode;
}) {
  const title = useRef<HTMLHeadingElement>(null);

  useLayoutEffect(() => {
    title.current?.focus();
  }, [eventPath, view]);

  return (
    <div className="dashboard-panel dashboard-stack">
      <div className="event-view-navigation">
        <nav className="dashboard-actions event-view-links" aria-label="เมนูนัดหมาย">
          <Link className="home-action" to={eventPath} state={{ homePath }}
            aria-current={view === 'response' ? 'page' : undefined}>คำตอบของคุณ</Link>
          <Link className="home-action" to={eventPath + '/dashboard'} state={{ homePath }}
            aria-current={view === 'attendees' ? 'page' : undefined}>ใครไปบ้าง</Link>
        </nav>
        <h2 className={view === 'response' ? 'event-response-heading' : undefined} ref={title} tabIndex={-1}>{view === 'response' ? 'คำตอบของคุณ' : 'ใครไปบ้าง'}</h2>
      </div>
      {children}
    </div>
  );
}
