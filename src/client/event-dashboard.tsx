import { useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import type { EventDashboard } from '../shared/event-dashboard.ts';
import { rsvpLabels } from '../shared/event-response.ts';
import { canonicalEventPath, isHomePath } from '../shared/return-to.ts';
import { lifecycleStatusLabels } from './event-management.tsx';
import { formatEventTime } from './event-time.ts';

const tabs = { participants: 'ผู้เข้าร่วม', food: 'อาหาร', payments: 'การชำระเงิน' } as const;
type DashboardTab = keyof typeof tabs;
type Cursors = (string | null)[];
type DashboardState = {
  page: EventDashboard | null;
  cursors: Cursors;
  status: 'loading' | 'ready' | 'failed' | 'unavailable';
};

function count(value: string | number) {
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

function ParticipantList({ items, empty }: { items: EventDashboard['participants']['items']; empty: boolean }) {
  if (!items.length) return <p className="dashboard-muted">{empty ? 'ยังไม่มีคำตอบ' : 'ไม่มีคำตอบในหน้านี้'}</p>;
  return (
    <ul className="dashboard-participants">
      {items.map((person) => (
        <li key={person.id}>
          <div className="dashboard-actions">
            {person.pictureUrl && <img src={person.pictureUrl} alt="" width={36} height={36} loading="lazy" referrerPolicy="no-referrer" />}
            <p><strong>{person.displayName}</strong> · {rsvpLabels[person.rsvpStatus]}
              {person.rsvpStatus === 'GOING' && ` ${count(person.guestCount)} คน`}</p>
          </div>
          {person.updatedAt && <p className="dashboard-muted">ตอบล่าสุด <DashboardTime value={person.updatedAt} /></p>}
          {!!person.foodOrders?.length && (
            <ul className="dashboard-list">
              {person.foodOrders.map((order) => (
                <li key={order.menuItemId}>{order.name} · {count(order.quantity)} รายการ
                  {order.notes && <p className="access-notice">หมายเหตุอาหาร · {order.notes}</p>}</li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ul>
  );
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
  const homePath = isHomePath(locationState?.homePath) ? locationState.homePath : '/';
  const eventPath = canonicalEventPath(eventId);
  const [request, setRequest] = useState<Cursors>([null]);
  const [dashboard, setDashboard] = useState<DashboardState>({ page: null, cursors: [null], status: 'loading' });
  const [tab, setTab] = useState<DashboardTab>('participants');
  const { page, cursors, status } = dashboard;
  const activeTab = (tab === 'food' && !page?.food) || (tab === 'payments' && !page?.payments) ? 'participants' : tab;
  const [announcement, setAnnouncement] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    const cursor = request.at(-1);
    const query = cursor ? '?cursor=' + encodeURIComponent(cursor) : '';
    async function read() {
      try {
        const response = await fetch('/api' + eventPath + '/dashboard' + query, {
          signal: controller.signal, cache: 'no-store', redirect: 'error',
        });
        if (controller.signal.aborted) return;
        if (response.status === 401 || response.status === 404) {
          setDashboard({ page: null, cursors: [null], status: 'unavailable' });
          if (response.status === 401) refreshSession();
          return;
        }
        if (!response.ok) throw new Error('Dashboard read failed');
        const { data } = await response.json() as { data: EventDashboard };
        if (controller.signal.aborted) return;
        if (typeof data?.title !== 'string' || !data.summary || !Array.isArray(data.participants?.items)) {
          throw new Error('Dashboard response invalid');
        }
        setDashboard({ page: data, cursors: request, status: 'ready' });
        setTab((current) => (current === 'food' && !data.food) || (current === 'payments' && !data.payments) ? 'participants' : current);
        setAnnouncement(request.length > 1 ? `โหลดคำตอบหน้า ${request.length} แล้ว` : 'อัปเดตข้อมูลแล้ว');
      } catch {
        if (!controller.signal.aborted) setDashboard((current) => ({ ...current, status: 'failed' }));
      }
    }
    void read();
    return () => controller.abort();
  }, [eventPath, refreshSession, request]);

  function load(next: Cursors) {
    if (status === 'loading') return;
    setDashboard((current) => ({ ...current, status: 'loading' }));
    setAnnouncement('');
    setRequest(next);
  }

  if (status === 'unavailable') return unavailable;
  const previous = cursors.length > 1;
  const next = page?.participants.nextCursor;
  const busy = status === 'loading';

  return (
    <div className="dashboard-stack">
      <header className="dashboard-stack">
        <nav className="dashboard-actions dashboard-navigation" aria-label="เมนูนัดหมาย">
          <Link to={homePath}>หน้าหลัก</Link>
          <Link to={eventPath} state={{ homePath }}>คำตอบของคุณ</Link>
          {page?.viewerRole === 'organizer' && <Link to={eventPath + '/manage'} state={{ homePath }}>จัดการสถานะนัดหมาย</Link>}
        </nav>
        <h1>สรุปนัดหมาย</h1>
        {page && (
          <>
            <p>{page.title}{page.restaurantName && ` · ${page.restaurantName}`}</p>
            <p className="dashboard-muted">
              {page.eventDateTime && <><DashboardTime value={page.eventDateTime} /> · </>}
              {page.locationName && <>{page.locationName} · </>}
              {lifecycleStatusLabels[page.effectiveStatus]}
            </p>
            {page.responseDeadline && <p className="dashboard-muted">ตอบภายใน <DashboardTime value={page.responseDeadline} /></p>}
            {page.effectiveStatus === 'CANCELLED' && <p className="access-notice">นัดหมายถูกยกเลิก · ดูประวัติเท่านั้น</p>}
            {page.effectiveStatus === 'COMPLETED' && <p className="access-notice">นัดหมายเสร็จสิ้น · ดูประวัติเท่านั้น</p>}
          </>
        )}
      </header>
      <section className="dashboard-panel dashboard-stack" aria-labelledby="dashboard-overview">
        <h2 id="dashboard-overview">ภาพรวม</h2>
        {page && (
          <>
            <p><strong>{count(page.summary.goingCount)} คน</strong> จาก <strong>{count(page.summary.goingAccountCount)} บัญชี</strong> ที่ยืนยันเข้าร่วม</p>
            <p>ตอบแล้ว {count(page.summary.responseAccountCount)} บัญชี</p>
            {page.food && <p>จำนวนอาหารทั้งหมด {count(page.food.totalQuantity)} รายการ</p>}
            <p className="dashboard-muted">ข้อมูลล่าสุด <DashboardTime value={page.snapshotAt} /></p>
          </>
        )}
        <div className="dashboard-actions">
          <button type="button" className="home-action" aria-disabled={busy} onClick={() => load([null])}>อัปเดตข้อมูล</button>
        </div>
        <p role="status" className={busy ? 'access-notice' : 'sr-only'}>{busy ? 'กำลังอัปเดตข้อมูลสรุป…' : announcement}</p>
        {status === 'failed' && <p className="access-notice" role="alert">อัปเดตข้อมูลสรุปไม่สำเร็จ ลองกดอัปเดตข้อมูลอีกครั้ง</p>}
      </section>
      {page && (
        <section className="dashboard-panel dashboard-stack" aria-labelledby="dashboard-details">
          <h2 id="dashboard-details">รายละเอียด</h2>
          <div className="dashboard-actions" role="group" aria-label="เลือกข้อมูลสรุป">
            {(Object.keys(tabs) as DashboardTab[]).filter((key) => key === 'participants' || page[key]).map((key) => (
              <button type="button" key={key} className={activeTab === key ? 'home-action home-primary' : 'home-action'}
                aria-pressed={activeTab === key} aria-controls={`dashboard-${key}`} onClick={() => setTab(key)}>
                {tabs[key]}
              </button>
            ))}
          </div>
          <section className="dashboard-stack" id="dashboard-participants" aria-labelledby="dashboard-participants-title" hidden={activeTab !== 'participants'}>
            <h3 id="dashboard-participants-title">ผู้เข้าร่วม</h3>
            <p className="dashboard-muted">ยังไม่แน่ใจ {count(page.summary.maybeAccountCount)} · ไม่เข้าร่วม {count(page.summary.notGoingAccountCount)}</p>
            <ParticipantList items={page.participants.items} empty={page.summary.responseAccountCount === 0} />
          </section>
          {page.food && (
            <section className="dashboard-stack" id="dashboard-food" aria-labelledby="dashboard-food-title" hidden={activeTab !== 'food'}>
              <h3 id="dashboard-food-title">อาหาร</h3>
              <DashboardFood food={page.food} />
            </section>
          )}
          {page.payments && (
            <section className="dashboard-stack" id="dashboard-payments" aria-labelledby="dashboard-payments-title" hidden={activeTab !== 'payments'}>
              <h3 id="dashboard-payments-title">การชำระเงิน</h3>
              <DashboardPayments payments={page.payments} going={page.summary.goingAccountCount} items={page.participants.items} />
            </section>
          )}
          {activeTab !== 'food' && (previous || next) && (
            <div className="dashboard-actions" role="group" aria-label="เปลี่ยนหน้าผู้เข้าร่วม">
              <button type="button" className="home-action" aria-disabled={!previous || busy}
                onClick={() => { if (previous) load(cursors.slice(0, -1)); }}>หน้าก่อนหน้า</button>
              <span>หน้า {count(cursors.length)}</span>
              <button type="button" className="home-action" aria-disabled={!next || busy}
                onClick={() => { if (next) load([...cursors, next]); }}>หน้าถัดไป</button>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
