import { useEffect, useRef, useState, type Ref } from 'react';
import { Link, useSearchParams } from 'react-router';
import { eventViews, isEventView, type EventCard, type EventCardPage, type EventView } from '../shared/my-events.ts';
import { isCanonicalEventPath } from '../shared/return-to.ts';

const viewLabels = { created: 'ที่ฉันสร้าง', joined: 'ที่ฉันตอบรับ', past: 'ที่ผ่านมา' };
const statusLabels = {
  DRAFT: 'ฉบับร่าง',
  PUBLISHED: 'เปิดรับคำตอบ',
  CLOSED: 'ปิดรับคำตอบ',
  COMPLETED: 'เสร็จสิ้น',
  CANCELLED: 'ยกเลิกแล้ว',
};
const responseLabels = { GOING: 'เข้าร่วม', MAYBE: 'ยังไม่แน่ใจ', NOT_GOING: 'ไม่เข้าร่วม' };

const dateFormatter = new Intl.DateTimeFormat('th-TH-u-ca-buddhist', {
  timeZone: 'Asia/Bangkok',
  weekday: 'long',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

function formatEventTime(value: string) {
  const parts = Object.fromEntries(dateFormatter.formatToParts(new Date(value)).map(({ type, value }) => [type, value]));
  return `${parts.weekday?.replace(/^วัน/, '') ?? ''} ${parts.day} ${parts.month} ${parts.year} เวลา ${parts.hour}:${parts.minute} น.`;
}

function CreateAction() {
  return <Link className="home-action home-primary" to="/events/new">สร้างนัดหมาย</Link>;
}

function homePath(view: EventView) {
  return view === 'created' ? '/' : '/?view=' + view;
}

function HomeEventCard({ card, view, actionRef }: { card: EventCard; view: EventView; actionRef?: Ref<HTMLAnchorElement> }) {
  const { effectiveStatus, eventDateTime, canonicalPath, restaurantName, locationName, rsvpStatus, isPaid } = card;
  const place = restaurantName || locationName;
  const action = effectiveStatus === 'COMPLETED' ? 'ดูประวัตินัดหมาย'
    : effectiveStatus === 'CANCELLED' ? 'ดูประวัตินัดที่ยกเลิก' : 'เปิดนัดหมาย';

  return (
    <article className="access-panel">
      <header>
        <p className="home-status" data-status={effectiveStatus}>{statusLabels[effectiveStatus]}</p>
        <h3>{card.title}</h3>
      </header>
      {(eventDateTime || place) && (
        <p>
          {eventDateTime && <time dateTime={eventDateTime}>{formatEventTime(eventDateTime)}</time>}
          {eventDateTime && place && ' · '}
          {place}
        </p>
      )}
      <p className="home-card-response">
        ผู้เข้าร่วม {card.goingCount} คน
        {rsvpStatus && ` · คำตอบของฉัน: ${responseLabels[rsvpStatus]}`}
        {isPaid !== null && (isPaid ? ' · จ่ายแล้ว' : ' · ยังไม่จ่าย')}
      </p>
      <Link ref={actionRef} className="home-action" to={canonicalPath} state={{ homePath: homePath(view) }}>{action}</Link>
    </article>
  );
}

type Listing = EventCardPage & { status: 'loading' | 'ready' | 'failed' };
type ListAction = 'retry' | 'more';
type PageRequest = { cursor: string | null; firstNewIndex: number; action?: ListAction };

function HomeEventResults({ view, refreshSession }: { view: EventView; refreshSession: () => void }) {
  const [request, setRequest] = useState<PageRequest>({ cursor: null, firstNewIndex: 0 });
  const [list, setList] = useState<Listing>({ items: [], nextCursor: null, status: 'loading' });
  const actionButton = useRef<HTMLButtonElement>(null);
  const firstNewLink = useRef<HTMLAnchorElement>(null);
  const emptyHeading = useRef<HTMLHeadingElement>(null);
  const viewHeading = useRef<HTMLHeadingElement>(null);
  const restoreFocus = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;

    async function load() {
      const query = new URLSearchParams({ view });
      if (request.cursor !== null) query.set('cursor', request.cursor);
      try {
        const response = await fetch('/api/events?' + query, { cache: 'no-store', redirect: 'error', signal });
        if (signal.aborted) return;
        if (response.status === 401) {
          refreshSession();
          return;
        }
        if (!response.ok) throw new Error('Unable to load events');
        const { data }: { data: EventCardPage } = await response.json();
        if (!Array.isArray(data?.items) || data.items.some((card) => !isCanonicalEventPath(card?.canonicalPath))
          || (data.nextCursor !== null && typeof data.nextCursor !== 'string')) {
          throw new Error('Invalid event list');
        }
        if (signal.aborted) return;
        restoreFocus.current = actionButton.current !== null && document.activeElement === actionButton.current;
        setList((current) => ({
          items: request.cursor === null ? data.items : [...current.items,
            ...data.items.filter((card) => !current.items.some((previous) => previous.id === card.id))],
          nextCursor: data.nextCursor,
          status: 'ready',
        }));
      } catch {
        if (!signal.aborted) setList((current) => ({ ...current, status: 'failed' }));
      }
    }

    void load();
    return () => controller.abort();
  }, [request, view, refreshSession]);

  useEffect(() => {
    if (list.status !== 'ready' || !restoreFocus.current) return;
    restoreFocus.current = false;
    (firstNewLink.current ?? emptyHeading.current ?? actionButton.current ?? viewHeading.current)?.focus();
  }, [list.status]);

  const loading = list.status === 'loading';
  const failed = list.status === 'failed';
  const empty = list.status === 'ready' && list.items.length === 0;
  const action = failed ? 'retry' : loading ? request.action : list.nextCursor !== null ? 'more' : undefined;

  function requestPage() {
    if (loading || !action) return;
    const cursor = action === 'retry' ? request.cursor : list.nextCursor;
    setList((current) => ({ ...current, status: 'loading' }));
    setRequest({ cursor, firstNewIndex: cursor === null ? 0 : list.items.length, action });
  }

  return (
    <section className="home-stack" aria-labelledby="current-view-title">
      <h2 id="current-view-title" ref={viewHeading} tabIndex={-1}>{viewLabels[view]}</h2>
      {list.items.map((card, index) => (
        <HomeEventCard key={card.id} card={card} view={view}
          actionRef={index === request.firstNewIndex ? firstNewLink : undefined} />
      ))}
      {(loading || failed || empty || action) && (
        <div className={loading || failed || empty ? 'access-panel' : undefined}>
          {loading && (
            <>
              <h3>กำลังโหลดนัดหมาย</h3>
              <p role="status">โปรดรอสักครู่</p>
            </>
          )}
          {failed && (
            <>
              <h3>โหลดนัดหมายไม่สำเร็จ</h3>
              <p className="access-notice" role="alert">ตรวจสอบการเชื่อมต่อแล้วลองอีกครั้ง</p>
            </>
          )}
          {empty && (
            <>
              <h3 ref={emptyHeading} tabIndex={-1}>ยังไม่มีนัดหมาย</h3>
              <p>สร้างนัดหมายแรกเพื่อเริ่มชวนคนในทีม</p>
              <CreateAction />
            </>
          )}
          {action && (
            <button type="button" ref={actionButton} aria-disabled={loading || undefined}
              className={action === 'retry' ? 'home-action home-primary' : 'home-action'} onClick={requestPage}>
              {action === 'retry' ? 'ลองอีกครั้ง' : 'โหลดเพิ่มเติม'}
            </button>
          )}
        </div>
      )}
    </section>
  );
}

export function MyEvents({ refreshSession }: { refreshSession: () => void }) {
  const [searchParams] = useSearchParams();
  const requestedView = searchParams.get('view');
  const view = isEventView(requestedView) ? requestedView : 'created';

  return (
    <div className="home-stack">
      <h1>นัดหมายของฉัน</h1>
      <div><CreateAction /></div>
      <nav className="home-views" aria-label="มุมมองนัดหมาย">
        {eventViews.map((item) => (
          <Link key={item} className="home-action" to={homePath(item)}
            aria-current={item === view ? 'page' : undefined}>{viewLabels[item]}</Link>
        ))}
      </nav>
      <HomeEventResults key={view} view={view} refreshSession={refreshSession} />
    </div>
  );
}

export function NewEventEntry() {
  return (
    <section className="access-panel" aria-labelledby="new-event-title">
      <h1 id="new-event-title">สร้างนัดหมาย</h1>
      <p>ยังไม่สามารถสร้างนัดหมายได้</p>
      <Link className="access-action" to="/">กลับไปหน้านัดหมายของฉัน</Link>
    </section>
  );
}
