import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import type { EventDashboard, SummarySection } from '../shared/event-dashboard.ts';
import { rsvpLabels } from '../shared/event-response.ts';
import type { RsvpStatus } from '../shared/my-events.ts';
import { canonicalEventPath } from '../shared/return-to.ts';
import {
  EventHeader, EventRefresh, EventRefreshFeedback, EventViewNavigation, eventHomePath, isEventHistory,
} from './event-header.tsx';
import { formatEventTime } from './event-time.ts';
import { recordBrowserProductEvent, useVisibleProductEvent } from './product-analytics.ts';
import { selectCopyText } from './clipboard.ts';

const tabs = { participants: 'ผู้เข้าร่วม', food: 'อาหาร', payments: 'การชำระเงิน' } as const;
type DashboardTab = keyof typeof tabs;
type AttendeeFilter = 'all' | RsvpStatus;
type DashboardSummary = EventDashboard['summary'];
type ParticipantPage = EventDashboard['participants'];
type Participant = ParticipantPage['items'][number];
type Cursors = (string | null)[];
type ListPage = ParticipantPage & { cursors: Cursors; version: number; exhausted?: boolean };
type DashboardState = {
  page: Omit<EventDashboard, 'participants'> | null;
  version: number;
  attendeePages: Partial<Record<AttendeeFilter, ListPage>>;
  paymentPage?: ListPage;
};
type ReadRequest = {
  section: 'header' | 'participants' | 'payments';
  filter: AttendeeFilter;
  direction: 'first' | 'previous' | 'next' | 'current';
  cursors: Cursors;
  firstPage?: ListPage;
};
type DashboardRead = {
  request: ReadRequest;
  status: 'loading' | 'ready' | 'failed' | 'unavailable';
  failedRequest?: ReadRequest;
};

const filterOptions = [
  ['all', 'ทั้งหมด'],
  ['GOING', 'ไป'],
  ['MAYBE', rsvpLabels.MAYBE],
  ['NOT_GOING', 'ไม่ไป'],
] as const satisfies readonly [AttendeeFilter, string][];
const filterCounts = {
  all: 'responseAccountCount',
  GOING: 'goingAccountCount',
  MAYBE: 'maybeAccountCount',
  NOT_GOING: 'notGoingAccountCount',
} as const satisfies Record<AttendeeFilter, keyof DashboardSummary>;
const emptyDashboard: DashboardState = { page: null, version: 0, attendeePages: {} };
const firstRequest: ReadRequest = { section: 'header', filter: 'all', direction: 'first', cursors: [null] };

type CopyResult = { status: 'loading' | 'copied' | 'failed' | 'unavailable' }
  | { status: 'manual'; text: string };

const copyFeedback = {
  loading: 'กำลังโหลดข้อความสรุป…',
  copied: 'คัดลอกสรุปแล้ว',
  failed: 'โหลดข้อความสรุปไม่สำเร็จ ลองอีกครั้ง',
  unavailable: 'ไม่มีข้อความสรุปสำหรับส่วนนี้',
  manual: 'เลือกข้อความแล้ว คัดลอกด้วยเมนูหรือแป้นพิมพ์ได้เลย',
};

function DashboardCopy({ section, result, onCopy }: {
  section: SummarySection;
  result?: CopyResult;
  onCopy: (section: SummarySection) => void;
}) {
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (result?.status === 'manual') selectCopyText(field.current);
  }, [result]);

  return (
    <div className="dashboard-stack">
      <div className="dashboard-actions">
        <button type="button" className="home-action" aria-disabled={result?.status === 'loading' || undefined}
          onClick={() => { if (result?.status !== 'loading') onCopy(section); }}>
          คัดลอกสรุป{section === 'event' ? 'นัดหมาย' : tabs[section]}
        </button>
      </div>
      {result && <p className="access-notice" role={result.status === 'failed' ? 'alert' : 'status'}>
        {copyFeedback[result.status]}
      </p>}
      {result?.status === 'manual' && (
        <div className="draft-field">
          <label htmlFor={`dashboard-copy-${section}`}>ข้อความสรุปสำหรับคัดลอก</label>
          <textarea id={`dashboard-copy-${section}`} ref={field} value={result.text} rows={4} readOnly />
        </div>
      )}
    </div>
  );
}

function count(value: string | number | bigint) {
  return BigInt(value).toLocaleString('th-TH');
}

function formatCompletionPercent(value: number) {
  if (value > 0 && value < 0.01) return '<0.01%';
  if (value > 99.99 && value < 100) return '>99.99%';
  return `${value.toLocaleString('th-TH', { maximumFractionDigits: 2 })}%`;
}

function DashboardTime({ value }: { value: string }) {
  return <time dateTime={value}>{formatEventTime(value)}</time>;
}

function AttendeeTotals({ summary }: { summary: DashboardSummary }) {
  return (
    <dl className="attendee-totals" aria-label="ยอดผู้เข้าร่วมทั้งนัดหมาย">
      <div><dt>บัญชีที่ไป</dt><dd>{count(summary.goingAccountCount)}</dd></div>
      <div><dt>ผู้ติดตาม</dt><dd>{count(BigInt(summary.goingCount) - BigInt(summary.goingAccountCount))}</dd></div>
      <div><dt>คนทั้งหมด</dt><dd>{count(summary.goingCount)}</dd></div>
    </dl>
  );
}

function ParticipantAvatar({ name, picture }: { name: string; picture: string | null }) {
  const [failedPicture, setFailedPicture] = useState<string | null>(null);
  if (picture && picture !== failedPicture) {
    return <img className="attendee-avatar" src={picture} alt="" width={44} height={44} loading="lazy"
      referrerPolicy="no-referrer" onError={() => setFailedPicture(picture)} />;
  }
  return <span className="attendee-avatar" aria-hidden="true">{Array.from(name.trim())[0]?.toLocaleUpperCase()}</span>;
}

function ParticipantList({ items }: { items: Participant[] }) {
  if (!items.length) return null;
  return (
    <ul className="dashboard-participants">
      {items.map((person) => (
        <li key={person.id} className="attendee-row">
          <ParticipantAvatar name={person.displayName} picture={person.pictureUrl} />
          <div className="attendee-row-content">
            <strong>{person.displayName}</strong>
            <p className="dashboard-muted attendee-status" data-attendance={person.rsvpStatus}>{rsvpLabels[person.rsvpStatus]}
              {person.rsvpStatus === 'GOING' && ` · ผู้ติดตาม ${count(BigInt(person.guestCount) - 1n)} คน`}
            </p>
            {(person.updatedAt || !!person.foodOrders?.length) && (
              <details className="attendee-details">
                <summary aria-label={`ดูรายละเอียดคำตอบของ ${person.displayName}`}>ดูรายละเอียดคำตอบ</summary>
                {person.updatedAt && <p className="dashboard-muted">ตอบล่าสุด <DashboardTime value={person.updatedAt} /></p>}
                {!!person.foodOrders?.length && (
                  <ul className="dashboard-list">
                    {person.foodOrders.map((order) => (
                      <li key={order.menuItemId}>{order.name} · {count(order.quantity)} รายการ
                        {order.notes && <p className="access-notice">หมายเหตุอาหาร · {order.notes}</p>}</li>
                    ))}
                  </ul>
                )}
              </details>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

function DashboardPager({ page, name, busy, retry, onPage }: {
  page?: ListPage;
  name: string;
  busy: boolean;
  retry?: () => void;
  onPage: (page: ListPage, direction: 'previous' | 'next') => void;
}) {
  const previous = (page?.cursors.length ?? 0) > 1;
  const next = !!page?.nextCursor;
  if (!previous && !next && !page?.exhausted && !retry) return null;
  return (
    <div className="dashboard-actions" role="group" aria-label={name}>
      {page && (previous || next || page.exhausted) && (
        <>
          <button type="button" className="home-action" aria-disabled={!previous || busy}
            onClick={() => { if (previous && !busy) onPage(page, 'previous'); }}>หน้าก่อนหน้า</button>
          <span>หน้า {count(page.cursors.length)}</span>
          <button type="button" className="home-action" aria-disabled={!next || busy}
            onClick={() => { if (next && !busy) onPage(page, 'next'); }}>หน้าถัดไป</button>
        </>
      )}
      {retry && <button type="button" className="home-action" onClick={retry}>ลองโหลดรายชื่ออีกครั้ง</button>}
    </div>
  );
}

function withoutRowDetails<T extends ListPage | undefined>(page: T, section: 'food' | 'payments'): T {
  if (!page) return page;
  return {
    ...page,
    items: page.items.map((person) => section === 'food'
      ? { ...person, foodOrders: undefined, foodAmount: undefined }
      : { ...person, isPaid: undefined }),
  };
}

function hideSection(current: DashboardState, section: 'food' | 'payments'): DashboardState {
  if (!current.page?.[section]) return current;
  return {
    ...current,
    page: { ...current.page, [section]: undefined },
    attendeePages: Object.fromEntries(Object.entries(current.attendeePages)
      .map(([key, page]) => [key, withoutRowDetails(page, section)])),
    paymentPage: withoutRowDetails(current.paymentPage, section),
  };
}

function DashboardFood({ food }: { food: NonNullable<EventDashboard['food']> }) {
  if (!food.items.length) return <p className="dashboard-muted">ยังไม่มีรายการอาหารจากผู้ที่ยืนยันเข้าร่วม</p>;
  return (
    <>
      <ul className="dashboard-list">
        {food.items.map(({ menuItemId, name, quantity, knownAmount }) => (
          <li key={menuItemId}>{name} · {count(quantity)} รายการ · {knownAmount === null ? 'ยังไม่ระบุราคา' : `฿${knownAmount}`}</li>
        ))}
      </ul>
      {food.knownSubtotal !== null && <p><strong>
        {food.unknownItemCount ? 'ยอดเฉพาะรายการที่ทราบราคา' : 'ค่าอาหารทั้งหมด'} ฿{food.knownSubtotal}
      </strong></p>}
      {food.unknownItemCount > 0 && <p className="dashboard-muted">
        มี {count(food.unknownItemCount)} รายการที่ยังไม่ระบุราคา
        {food.knownSubtotal === null ? ' จึงยังสรุปยอดค่าอาหารไม่ได้' : ' ยอดนี้ยังไม่ใช่ยอดทั้งหมด'}
      </p>}
    </>
  );
}

function DashboardPayments({ payments, going, items }: {
  payments: NonNullable<EventDashboard['payments']>;
  going: number;
  items: EventDashboard['participants']['items'];
}) {
  const goingRows = items.filter((person) => person.rsvpStatus === 'GOING');
  return (
    <>
      {payments.completionPercent === null ? <p className="dashboard-muted">ยังไม่มีบัญชีที่ยืนยันเข้าร่วม</p> : (
        <>
          <p><strong>แจ้งว่าจ่ายแล้ว {count(payments.paidAccountCount)} จาก {count(going)} บัญชี</strong> ที่ยืนยันเข้าร่วม</p>
          <p>แจ้งว่าจ่ายแล้ว <strong>{formatCompletionPercent(payments.completionPercent)}</strong> · ยังไม่แจ้งว่าจ่าย {count(payments.unpaidAccountCount)} บัญชี</p>
        </>
      )}
      <p className="dashboard-muted">สถานะมาจากการแจ้งของผู้เข้าร่วมแต่ละบัญชี</p>
      {goingRows.length > 0 ? (
        <ul className="dashboard-participants">
          {goingRows.map(({ id, displayName, guestCount, foodAmount, foodOrders, isPaid }) => (
            <li key={id}>
              <p><strong>{displayName}</strong> · {count(guestCount)} คน · {isPaid ? 'แจ้งว่าจ่ายแล้ว' : 'ยังไม่แจ้งว่าจ่าย'}</p>
              {foodAmount && <p className="dashboard-muted">{
                !foodOrders?.length ? 'ไม่มีรายการอาหาร' : foodAmount.totalAmount === null
                  ? 'ยังไม่ทราบค่าอาหารทั้งหมด' : `ค่าอาหาร ฿${foodAmount.totalAmount}`
              }</p>}
            </li>
          ))}
        </ul>
      ) : going > 0 && <p className="dashboard-muted">ไม่มีบัญชีที่ยืนยันเข้าร่วมในหน้านี้</p>}
    </>
  );
}

export function EventDashboardView({ eventId, refreshSession, unavailable }: {
  eventId: string;
  refreshSession: () => void;
  unavailable: ReactNode;
}) {
  const { state: locationState } = useLocation();
  const eventPath = canonicalEventPath(eventId);
  const [read, setRead] = useState<DashboardRead>({ request: firstRequest, status: 'loading' });
  const [dashboard, setDashboard] = useState(emptyDashboard);
  const [filter, setFilter] = useState<AttendeeFilter>('all');
  const [tab, setTab] = useState<DashboardTab>('participants');
  const { page, attendeePages, paymentPage } = dashboard;
  const { request, status, failedRequest } = read;
  useVisibleProductEvent('dashboard_viewed', page !== null);
  const activeTab = (tab === 'food' && !page?.food) || (tab === 'payments' && !page?.payments) ? 'participants' : tab;
  const [copy, setCopy] = useState<{ section: SummarySection; result: CopyResult } | null>(null);
  const copyRequest = useRef<AbortController | null>(null);
  const readRequest = useRef<AbortController | null>(null);
  const readVersion = useRef(0);
  const participantTab = useRef<HTMLButtonElement>(null);
  const participantStatus = useRef<HTMLParagraphElement>(null);
  const paymentStatus = useRef<HTMLParagraphElement>(null);

  function recoverSectionFocus(section: 'food' | 'payments') {
    const focused = document.activeElement;
    const sectionId = `dashboard-${section}`;
    if (focused?.getAttribute('aria-controls') === sectionId || focused?.closest('#' + sectionId)) {
      participantTab.current?.focus();
    }
  }

  useEffect(() => () => copyRequest.current?.abort(), []);

  useEffect(() => {
    const controller = new AbortController();
    readRequest.current = controller;
    const { signal } = controller;
    async function loadPages() {
      let current = request;
      try {
        while (!signal.aborted) {
          const cursor = current.cursors.at(-1);
          const query = cursor ? '?cursor=' + encodeURIComponent(cursor) : '';
          const response = await fetch('/api' + eventPath + '/dashboard' + query, {
            signal, cache: 'no-store', redirect: 'error',
          });
          if (signal.aborted) return;
          if (response.status === 401 || response.status === 403 || response.status === 404) {
            copyRequest.current?.abort();
            setCopy(null);
            setDashboard(emptyDashboard);
            setRead({ request, status: 'unavailable' });
            if (response.status === 401) refreshSession();
            return;
          }
          if (!response.ok) throw new Error('Dashboard read failed');
          const { data } = await response.json() as { data: EventDashboard };
          if (signal.aborted) return;
          if (typeof data?.title !== 'string' || !data.summary || !Array.isArray(data.participants?.items)) {
            throw new Error('Dashboard response invalid');
          }
          const { participants, ...overview } = data;
          const { section, filter, direction, cursors } = current;
          const version = ++readVersion.current;
          let firstPage = current.firstPage;
          if (section === 'header' && cursor === null) firstPage = { ...participants, cursors: [null], version };
          for (const feature of ['food', 'payments'] as const) {
            if (!overview[feature]) {
              recoverSectionFocus(feature);
              setDashboard((previous) => hideSection(previous, feature));
              firstPage = withoutRowDetails(firstPage, feature);
            }
          }
          setTab((tab) => (tab === 'food' && !data.food) || (tab === 'payments' && !data.payments) ? 'participants' : tab);
          const items = section === 'payments' || filter === 'all' ? participants.items
            : participants.items.filter((person) => person.rsvpStatus === filter);

          const nextCursor = participants.nextCursor;
          const empty = data.summary[filterCounts[filter]] === 0;
          const missingMatch = !items.length && !empty && section !== 'payments';
          if (missingMatch) {
            if (direction === 'previous' && cursors.length > 1) {
              current = { ...current, cursors: cursors.slice(0, -1) };
              continue;
            }
            if (direction !== 'previous' && nextCursor) {
              current = { ...current, cursors: [...cursors.slice(0, -1), nextCursor], firstPage };
              continue;
            }
            if (direction === 'current' && cursor !== null) {
              current = { ...current, direction: 'first', cursors: [null] };
              continue;
            }
          }
          const result: ListPage = { items, nextCursor: empty ? null : nextCursor, cursors, version };
          setDashboard((previous) => {
            if (section === 'payments') return { ...previous, page: overview, version, paymentPage: result };
            const shown = previous.attendeePages[filter];
            let attendeePage = result;
            if (shown && missingMatch) {
              if (direction === 'next') attendeePage = { ...shown, nextCursor: null, exhausted: true };
              if (direction === 'previous') attendeePage = { ...shown, cursors: shown.cursors.slice(-1) };
            }
            return {
              page: overview,
              version,
              attendeePages: { ...previous.attendeePages, [filter]: attendeePage },
              paymentPage: firstPage ?? previous.paymentPage,
            };
          });
          setRead({ request, status: 'ready' });
          return;
        }
      } catch {
        if (!signal.aborted) setRead({ request, status: 'failed', failedRequest: current });
      }
    }
    void loadPages();
    return () => controller.abort();
  }, [eventPath, refreshSession, request]);

  function clearCopy() {
    copyRequest.current?.abort();
    setCopy(null);
  }

  async function copySummary(section: SummarySection) {
    copyRequest.current?.abort();
    const controller = new AbortController();
    copyRequest.current = controller;
    const { signal } = controller;
    setCopy({ section, result: { status: 'loading' } });
    try {
      const response = await fetch('/api' + eventPath + '/summary?section=' + section, {
        signal, cache: 'no-store', redirect: 'error',
      });
      if (signal.aborted) return;
      if (response.status === 401 || response.status === 403 || response.status === 404) {
        readRequest.current?.abort();
        setCopy(null);
        setDashboard(emptyDashboard);
        setRead({ request, status: 'unavailable' });
        if (response.status === 401) refreshSession();
        return;
      }
      if (!response.ok) throw new Error('Summary read failed');
      const payload = await response.json();
      if (signal.aborted) return;
      const summaryText = payload.data?.text;
      if (summaryText === null && (section === 'food' || section === 'payments')) {
        recoverSectionFocus(section);
        setDashboard((current) => hideSection(current, section));
        setTab('participants');
        setCopy({ section, result: { status: 'unavailable' } });
        return;
      }
      if (typeof summaryText !== 'string' || !summaryText) throw new Error('Summary response invalid');
      try {
        await navigator.clipboard.writeText(summaryText);
        recordBrowserProductEvent('summary_copied');
        if (!signal.aborted) setCopy({ section, result: { status: 'copied' } });
      } catch {
        if (!signal.aborted) setCopy({ section, result: { status: 'manual', text: summaryText } });
      }
    } catch {
      if (!signal.aborted) setCopy({ section, result: { status: 'failed' } });
    }
  }

  function summaryCopy(section: SummarySection) {
    return <DashboardCopy section={section} result={copy?.section === section ? copy.result : undefined}
      onCopy={(next) => void copySummary(next)} />;
  }

  function load(next: ReadRequest) {
    readRequest.current?.abort();
    clearCopy();
    setRead({ request: { ...next }, status: 'loading' });
  }

  function turnPage(list: ListPage, section: 'participants' | 'payments', direction: 'previous' | 'next') {
    const cursors = direction === 'previous' ? list.cursors.slice(0, -1)
      : [...list.cursors, list.nextCursor];
    load({ section, filter: section === 'participants' ? filter : 'all', direction, cursors });
  }

  const reading = status === 'loading';
  const updating = request.section === 'header';
  const attendees = attendeePages[filter];
  const activeList = activeTab === 'payments' ? paymentPage : attendees;
  const staleSection = page && !reading && status !== 'unavailable' && activeTab !== 'food'
    && request.section !== activeTab && activeList?.version !== dashboard.version ? activeTab : null;
  const staleCursors = activeList?.cursors;
  useEffect(() => {
    if (!staleSection) return;
    load({
      section: staleSection,
      filter: staleSection === 'payments' ? 'all' : filter,
      direction: 'current',
      cursors: staleCursors ?? [null],
    });
  }, [staleSection, staleCursors, filter]);

  if (status === 'unavailable') return unavailable;
  const busy = reading || staleSection !== null;
  const attendeeBusy = reading || staleSection === 'participants';
  const paymentBusy = reading || staleSection === 'payments';
  const attendeeEmpty = page?.summary[filterCounts[filter]] === 0;
  const emptyMessage = filter === 'all' ? 'ยังไม่มีคำตอบ' : 'ไม่มีคำตอบสถานะนี้';
  const attendeeFailure = failedRequest?.section === 'participants' ? failedRequest : undefined;
  const paymentFailure = failedRequest?.section === 'payments' ? failedRequest : undefined;
  const terminal = isEventHistory(page?.effectiveStatus);
  const homePath = eventHomePath(locationState?.homePath, page?.effectiveStatus);
  const refresh = {
    onRefresh: () => load(failedRequest?.section === 'header' ? failedRequest : { ...firstRequest, filter }),
    disabled: updating && reading,
    announcement: updating && reading ? 'กำลังอัปเดตข้อมูลสรุป…'
      : updating && status === 'ready' && request !== firstRequest ? 'อัปเดตข้อมูลแล้ว' : '',
    error: updating && status === 'failed' ? 'อัปเดตข้อมูลสรุปไม่สำเร็จ ลองกดดูข้อมูลล่าสุดอีกครั้ง' : undefined,
  };
  const attendeeMessage = attendeeBusy ? 'กำลังโหลดรายชื่อ…'
    : attendeeEmpty ? emptyMessage
    : status === 'failed' && request.section !== 'payments'
      ? attendees?.items.length ? 'แสดงรายชื่อล่าสุดที่โหลดสำเร็จ' : ''
      : attendees?.exhausted ? 'ไม่พบคำตอบเพิ่มเติม'
      : attendees?.items.length
        ? `โหลดคำตอบหน้า ${count(attendees.cursors.length)} แล้ว · แสดง ${count(attendees.items.length)} คำตอบในหน้านี้`
        : emptyMessage;

  return (
    <div className="dashboard-stack">
      {page ? (
        <>
          <EventHeader facts={page} refresh={refresh} />
          <EventViewNavigation eventPath={eventPath} homePath={homePath} view="attendees">
            <section className="dashboard-stack" aria-label="ภาพรวม">
              <AttendeeTotals summary={page.summary} />
              <p>ตอบแล้ว {count(page.summary.responseAccountCount)} บัญชี</p>
              {page.food && <p>จำนวนอาหารทั้งหมด {count(page.food.totalQuantity)} รายการ</p>}
              <p className="dashboard-muted">ข้อมูลล่าสุด <DashboardTime value={page.snapshotAt} /></p>
              {summaryCopy('event')}
            </section>
            <section className="dashboard-stack" aria-label="รายละเอียด">
              <div className="dashboard-actions dashboard-section-controls" role="group" aria-label="เลือกข้อมูลสรุป">
                {(Object.keys(tabs) as DashboardTab[]).filter((key) => key === 'participants' || page[key]).map((key) => (
                  <button type="button" key={key} className={activeTab === key ? 'home-action home-primary' : 'home-action'}
                    ref={key === 'participants' ? participantTab : undefined} aria-pressed={activeTab === key} aria-controls={`dashboard-${key}`} onClick={() => {
                      if (activeTab !== key) clearCopy();
                      setTab(key);
                    }}>
                    {tabs[key]}
                  </button>
                ))}
              </div>
              {copy?.result.status === 'unavailable' && <p className="access-notice" role="status">{copyFeedback.unavailable}</p>}
              <section className="dashboard-stack" id="dashboard-participants" aria-labelledby="dashboard-participants-title" hidden={activeTab !== 'participants'}>
                <h3 id="dashboard-participants-title">ผู้เข้าร่วม</h3>
                <div className="dashboard-actions attendee-filters" role="group" aria-label="กรองคำตอบ">
                  {filterOptions.map(([key, label]) => (
                    <button type="button" className="home-action" key={key} data-filter={key} aria-pressed={filter === key}
                      onClick={() => {
                        if (filter === key) return;
                        setFilter(key);
                        load({ ...firstRequest, section: 'participants', filter: key });
                      }}>
                      {label} ({count(page.summary[filterCounts[key]])})
                    </button>
                  ))}
                </div>
                <p className="dashboard-muted attendee-feedback" role="status" tabIndex={-1}
                  aria-label="สถานะรายชื่อผู้ตอบรับ" ref={participantStatus}>{attendeeMessage}</p>
                {attendeeFailure && <p className="access-notice" role="alert">โหลดรายชื่อไม่สำเร็จ ลองอีกครั้ง</p>}
                <ParticipantList items={attendeeEmpty ? [] : attendees?.items ?? []} />
                <DashboardPager page={attendeeEmpty ? undefined : attendees} name="เปลี่ยนหน้าผู้เข้าร่วม" busy={busy}
                  onPage={(list, direction) => turnPage(list, 'participants', direction)}
                  retry={attendeeFailure && (() => {
                    participantStatus.current?.focus();
                    load(attendeeFailure);
                  })} />
                {summaryCopy('participants')}
              </section>
              {page.food && (
                <section className="dashboard-stack" id="dashboard-food" aria-labelledby="dashboard-food-title" hidden={activeTab !== 'food'}>
                  <h3 id="dashboard-food-title">อาหาร</h3>
                  <DashboardFood food={page.food} />
                  {summaryCopy('food')}
                </section>
              )}
              {page.payments && (
                <section className="dashboard-stack" id="dashboard-payments" aria-labelledby="dashboard-payments-title" hidden={activeTab !== 'payments'}>
                  <h3 id="dashboard-payments-title">การชำระเงิน</h3>
                  <DashboardPayments payments={page.payments} going={page.summary.goingAccountCount}
                    items={page.summary.goingAccountCount ? paymentPage?.items ?? [] : []} />
                  <p className="dashboard-muted attendee-feedback" role="status" ref={paymentStatus} tabIndex={-1}>
                    {paymentBusy ? 'กำลังโหลดรายชื่อ…'
                      : paymentFailure && paymentPage?.items.length ? 'แสดงรายชื่อล่าสุดที่โหลดสำเร็จ'
                      : request.section === 'payments' && status === 'ready' && `โหลดรายชื่อหน้า ${count(paymentPage?.cursors.length ?? 1)} แล้ว`}
                  </p>
                  {paymentFailure && <p className="access-notice" role="alert">โหลดรายชื่อไม่สำเร็จ ลองอีกครั้ง</p>}
                  <DashboardPager page={paymentPage} name="เปลี่ยนหน้าการชำระเงิน" busy={busy}
                    onPage={(list, direction) => turnPage(list, 'payments', direction)}
                    retry={paymentFailure && (() => {
                      paymentStatus.current?.focus();
                      load(paymentFailure);
                    })} />
                  {summaryCopy('payments')}
                </section>
              )}
            </section>
          </EventViewNavigation>
        </>
      ) : <section className="dashboard-panel dashboard-stack" aria-labelledby="dashboard-overview">
        <div className="dashboard-actions">
          <EventRefresh {...refresh} />
          <Link className="home-action" to={eventPath} state={{ homePath }}>คำตอบของคุณ</Link>
        </div>
        <EventRefreshFeedback {...refresh} />
        <h2 id="dashboard-overview">ภาพรวม</h2>
      </section>}
      <div className="dashboard-actions">
        {page?.viewerRole === 'organizer' && !terminal &&
          <Link className="home-action" to={eventPath + '/manage'} state={{ homePath }}>จัดการสถานะนัดหมาย</Link>}
        <Link className="home-action" to={homePath}>
          {homePath === '/?view=past' ? 'กลับไปที่นัดหมายที่ผ่านมา' : 'กลับไปหน้านัดหมายของฉัน'}
        </Link>
      </div>
    </div>
  );
}
