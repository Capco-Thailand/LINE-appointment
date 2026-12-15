import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { isEventPreview, isEventShare, readPublicationFields,
  type EventPreviewData, type EventShareData } from '../shared/event-publication.ts';
import { canonicalEventPath, isCanonicalEventPath, isInvitationPath } from '../shared/return-to.ts';
import { UnavailableEvent } from './event-access.tsx';
import { formatEventTime } from './event-time.ts';
import { recordBrowserProductEvent } from './product-analytics.ts';
import { selectCopyText } from './clipboard.ts';
import { invitationUrl, shareInvitation } from './line-access.ts';

type View = 'preview' | 'share';
type PublicationRouteProps = { view: View; csrfToken: string; refreshSession: () => void };
type PublicationResult =
  | { kind: 'preview'; data: EventPreviewData }
  | { kind: 'share'; data: EventShareData }
  | { kind: 'session' | 'unavailable' | 'failed' };

const previewTitle = 'ตรวจสอบก่อนเผยแพร่';
const shareTitle = 'ลิงก์เชิญเข้าร่วมนัดหมาย';
const publishFailed = 'เผยแพร่ไม่สำเร็จ กรุณาตรวจสอบข้อมูลก่อนลองอีกครั้ง';
const reviewFresh = 'ข้อมูลแบบร่างเปลี่ยนไป กรุณาตรวจสอบข้อมูลล่าสุดก่อนเผยแพร่อีกครั้ง';

async function withPublicationTimeout<T>(signal: AbortSignal, request: (requestSignal: AbortSignal) => Promise<T>) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  const aborted = new Promise<never>((_, reject) => {
    controller.signal.addEventListener('abort', () => reject(controller.signal.reason), { once: true });
  });
  const timer = window.setTimeout(abort, 8000);
  if (signal.aborted) abort();
  else signal.addEventListener('abort', abort, { once: true });
  try {
    return await Promise.race([aborted, request(controller.signal)]);
  } finally {
    window.clearTimeout(timer);
    signal.removeEventListener('abort', abort);
  }
}

async function loadPublication(eventPath: string, view: View, signal: AbortSignal): Promise<PublicationResult> {
  try {
    return await withPublicationTimeout(signal, async (requestSignal) => {
      const response = await fetch('/api' + eventPath + '/' + view, {
        cache: 'no-store', redirect: 'error', signal: requestSignal,
      });
      if (response.status === 401) return { kind: 'session' };
      if (response.status === 404) return { kind: 'unavailable' };
      if (response.ok) {
        const { data } = await response.json();
        if (view === 'preview' && isEventPreview(data)) return { kind: 'preview', data };
        if (view === 'share' && isEventShare(data)) return { kind: 'share', data };
      }
      return { kind: 'failed' };
    });
  } catch {
    return { kind: 'failed' };
  }
}

function ReviewPreview({ initial, eventPath, csrfToken, refreshSession }:
  { initial: EventPreviewData; eventPath: string; csrfToken: string; refreshSession: () => void }) {
  const [preview, setPreview] = useState(initial);
  const [feedback, setFeedback] = useState('');
  const [busy, setBusy] = useState(false);
  const [needsCheck, setNeedsCheck] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const notice = useRef<HTMLParagraphElement>(null);
  const pending = useRef<AbortController | null>(null);
  const navigate = useNavigate();
  const { state } = useLocation();
  const returnState = { homePath: state?.homePath };
  const publishState = { ...returnState, published: true };

  useEffect(() => {
    heading.current?.focus();
    return () => pending.current?.abort();
  }, []);

  useEffect(() => {
    if (feedback) notice.current?.focus();
  }, [feedback]);

  async function recover(signal: AbortSignal, message: string) {
    const fresh = await loadPublication(eventPath, 'preview', signal);
    if (signal.aborted) return;
    if (fresh.kind === 'session') return refreshSession();
    if (fresh.kind === 'preview') {
      setPreview(fresh.data);
      setNeedsCheck(false);
      setFeedback(message);
      return;
    }
    const shared = await loadPublication(eventPath, 'share', signal);
    if (signal.aborted) return;
    if (shared.kind === 'session') return refreshSession();
    if (shared.kind === 'share') {
      void navigate(eventPath + '/share', { replace: true, state: publishState });
      return;
    }
    if (fresh.kind === 'unavailable' && shared.kind === 'unavailable') {
      void navigate(eventPath, { replace: true, state: returnState });
      return;
    }
    setNeedsCheck(true);
    setFeedback('ตรวจสอบผลการเผยแพร่ไม่ได้ กรุณาลองตรวจสอบอีกครั้ง');
  }

  async function publish(checkOnly = false) {
    if (pending.current || (!checkOnly && (needsCheck || Object.keys(preview.fields).length))) return;
    const controller = new AbortController();
    const { signal } = controller;
    pending.current = controller;
    setBusy(true);
    setFeedback('');
    try {
      if (checkOnly) return await recover(signal, publishFailed);
      const { response, payload } = await withPublicationTimeout(signal, async (requestSignal) => {
        const response = await fetch('/api' + eventPath + '/publish', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
          body: JSON.stringify({ expectedRevision: preview.revision }),
          cache: 'no-store',
          redirect: 'error',
          referrerPolicy: 'origin',
          signal: requestSignal,
        });
        return { response, payload: response.status === 401 ? null : await response.json() };
      });
      if (signal.aborted) return;
      if (response.status === 401) return refreshSession();
      const { data, error } = payload;
      if (response.ok && isInvitationPath(data?.invitationPath)) {
        void navigate(eventPath + '/share', { replace: true, state: publishState });
      } else if (response.status === 422) {
        const fields = readPublicationFields(error?.fields);
        if (fields) setPreview({ ...preview, fields });
        setFeedback('กรุณาตรวจสอบข้อมูลก่อนเผยแพร่');
      } else if (response.status === 403 && error?.code === 'INVALID_CSRF') {
        refreshSession();
      } else {
        await recover(signal, response.status === 409 ? reviewFresh : publishFailed);
      }
    } catch {
      if (!signal.aborted) await recover(signal, publishFailed);
    } finally {
      if (!signal.aborted) {
        pending.current = null;
        setBusy(false);
      }
    }
  }

  const { title, description, eventDateTime, locationName, restaurantName, enableFoodOrdering, activeMenu, fields } = preview;
  const restaurant = restaurantName?.trim();
  return (
    <section className="access-panel draft-panel publication-panel" aria-labelledby="preview-title">
      <div>
        <p className="home-status" data-status="DRAFT">ฉบับร่าง</p>
        <h1 id="preview-title" ref={heading} tabIndex={-1}>{previewTitle}</h1>
      </div>
      <div className="publication-facts">
        <h2>{title.trim() || 'ยังไม่ได้ระบุชื่อนัด'}</h2>
        {fields.title && <p className="draft-field-error">{fields.title}</p>}
        {description && <p>{description}</p>}
        {eventDateTime && <time dateTime={eventDateTime}>{formatEventTime(eventDateTime)}</time>}
        {fields.eventDateTime && <p className="draft-field-error">{fields.eventDateTime}</p>}
        {locationName && <p>{locationName}</p>}
      </div>
      {enableFoodOrdering && (
        <section className="publication-facts" aria-labelledby="preview-menu">
          <h2 id="preview-menu">ร้านอาหารและเมนู</h2>
          {restaurant && restaurant !== locationName && <p>{restaurant}</p>}
          {fields.restaurantName && <p className="draft-field-error">{fields.restaurantName}</p>}
          {activeMenu.length > 0 && (
            <ul>
              {activeMenu.map((item) => <li key={item.id}>{item.name} · {item.price === null ? 'ยังไม่ทราบราคา' : '฿' + item.price}</li>)}
            </ul>
          )}
          {fields.activeMenu && <p className="draft-field-error">{fields.activeMenu}</p>}
        </section>
      )}
      {feedback && <p className="access-notice" ref={notice} tabIndex={-1} role="alert">{feedback}</p>}
      <div className="draft-actions">
        {needsCheck
          ? <button type="button" disabled={busy} onClick={() => void publish(true)}>ตรวจสอบผลการเผยแพร่</button>
          : <button type="button" disabled={busy || Object.keys(fields).length > 0} onClick={() => void publish()}>เผยแพร่</button>}
        <Link className="home-action" to={eventPath + '/edit'} state={returnState}>แก้ไขแบบร่าง</Link>
        {enableFoodOrdering && <Link className="home-action" to={eventPath + '/menu'} state={returnState}>จัดการร้านอาหารและเมนู</Link>}
        <Link className="home-action" to={eventPath} state={returnState}>กลับไปหน้านัดหมาย</Link>
      </div>
      {busy && <p role="status">กำลังตรวจสอบการเผยแพร่</p>}
    </section>
  );
}

const deliveryFeedback = {
  sent: 'แชร์ไป LINE แล้ว',
  cancelled: 'ยกเลิกการแชร์แล้ว คุณยังคัดลอกลิงก์ได้',
  unknown: 'เปิดตัวเลือกการแชร์แล้ว ยังยืนยันการส่งไม่ได้ คุณยังคัดลอกลิงก์ได้',
  failed: 'แชร์ไป LINE ไม่สำเร็จ คุณยังคัดลอกลิงก์ได้',
  unavailable: 'ตัวเลือกการแชร์ของ LINE ใช้ไม่ได้ คุณยังคัดลอกลิงก์ได้',
};

function shortenShareText(text: string, limit: number) {
  if (text.length <= limit) return text;
  const end = limit - 1;
  const last = text.charCodeAt(end - 1);
  return text.slice(0, last >= 0xd800 && last <= 0xdbff ? end - 1 : end) + '…';
}

function ShareEvent({ data, eventPath }: { data: EventShareData; eventPath: string }) {
  const [feedback, setFeedback] = useState('');
  const [sending, setSending] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const { state } = useLocation();
  const url = invitationUrl(data.invitationPath);
  const date = data.eventDateTime ? formatEventTime(data.eventDateTime) : null;

  useEffect(() => {
    heading.current?.focus();
  }, []);

  async function send() {
    if (sending) return;
    setSending(true);
    setFeedback('กำลังเปิดตัวเลือกการแชร์ของ LINE');
    // LINE limits text to 5000 UTF-16 code units. Reserve space for date and invitation.
    const budget = 5000 - url.length - (date?.length ?? 0) - 3;
    const title = shortenShareText(data.title, data.locationName ? Math.floor(budget / 2) : budget);
    const venue = data.locationName && shortenShareText(data.locationName, budget - title.length);
    const message = [title, date, venue, url].filter(Boolean).join('\n');
    const outcome = await shareInvitation(message);
    if (outcome === 'sent') recordBrowserProductEvent('event_link_shared');
    setFeedback(deliveryFeedback[outcome]);
    setSending(false);
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setFeedback('คัดลอกลิงก์แล้ว');
    } catch {
      selectCopyText(field.current);
      setFeedback('เลือกลิงก์แล้ว คัดลอกด้วยเมนูหรือแป้นพิมพ์ได้เลย');
    }
  }

  return (
    <section className="access-panel draft-panel publication-panel" aria-labelledby="share-title">
      <div>
        {state?.published === true && <p className="home-status" data-status="PUBLISHED">เผยแพร่แล้ว</p>}
        <h1 id="share-title" ref={heading} tabIndex={-1}>{shareTitle}</h1>
      </div>
      <div className="publication-facts">
        <h2>{data.title}</h2>
        {date && <time dateTime={data.eventDateTime ?? undefined}>{date}</time>}
        {data.locationName && <p>{data.locationName}</p>}
      </div>
      <div className="draft-form">
        <div className="draft-field">
          <label htmlFor="invite-link">ลิงก์เชิญ</label>
          <input id="invite-link" ref={field} type="text" inputMode="url" value={url} readOnly />
        </div>
        <div className="draft-actions">
          <button type="button" aria-disabled={sending || undefined} onClick={() => void send()}>แชร์ไป LINE</button>
          <button className="draft-secondary" type="button" onClick={() => void copy()}>คัดลอกลิงก์</button>
          <Link className="home-action" to={eventPath} state={{ homePath: state?.homePath }}>กลับไปหน้านัดหมาย</Link>
        </div>
        <p className={feedback ? 'access-notice' : undefined} role="status">{feedback}</p>
      </div>
    </section>
  );
}

function PublicationRequest({ view, eventPath, csrfToken, refreshSession }: PublicationRouteProps & { eventPath: string }) {
  const [result, setResult] = useState<PublicationResult>();
  const [attempt, setAttempt] = useState(0);
  const [retrying, setRetrying] = useState(false);
  const { state } = useLocation();

  useEffect(() => {
    const controller = new AbortController();
    void loadPublication(eventPath, view, controller.signal).then((next) => {
      if (controller.signal.aborted) return;
      if (next.kind === 'session') refreshSession();
      else {
        setResult(next);
        setRetrying(false);
      }
    });
    return () => controller.abort();
  }, [eventPath, view, refreshSession, attempt]);

  if (!result) return <section className="access-panel"><p role="status">กำลังเปิดนัดหมาย</p></section>;
  if (result.kind === 'unavailable') return <UnavailableEvent />;
  if (result.kind === 'preview') {
    return <ReviewPreview initial={result.data} eventPath={eventPath} csrfToken={csrfToken} refreshSession={refreshSession} />;
  }
  if (result.kind === 'share') return <ShareEvent data={result.data} eventPath={eventPath} />;
  return (
    <section className="access-panel">
      <h1>{view === 'preview' ? previewTitle : shareTitle}</h1>
      {retrying
        ? <p role="status">กำลังเปิดนัดหมาย</p>
        : <p role="alert">โหลดข้อมูลไม่สำเร็จ กรุณาลองอีกครั้ง</p>}
      <div className="draft-actions">
        <button type="button" aria-disabled={retrying || undefined} onClick={() => {
          if (retrying) return;
          setRetrying(true);
          setAttempt((count) => count + 1);
        }}>ลองอีกครั้ง</button>
        <Link className="home-action" to={eventPath} state={{ homePath: state?.homePath }}>กลับไปหน้านัดหมาย</Link>
      </div>
    </section>
  );
}

export function EventPublicationRoute(props: PublicationRouteProps) {
  const { segment } = useParams();
  const eventPath = segment && canonicalEventPath(segment);
  if (!isCanonicalEventPath(eventPath)) return <UnavailableEvent />;
  return <PublicationRequest {...props} key={eventPath + '/' + props.view} eventPath={eventPath} />;
}
