import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import {
  canReportPayment, rsvpLabels, type OwnPaymentInput, type OwnResponseView, type ResponsePreview, type RsvpInput,
} from '../shared/event-response.ts';
import type { EventStatus, RsvpStatus } from '../shared/my-events.ts';
import { Amount, FoodFields, SavedFood, foodLines, foodQuantityId, quantityNumber } from './event-rsvp-food.tsx';
import type { EventRefreshState } from './event-header.tsx';
import { useEventResponseDraft, type ResponseFields } from './event-response-draft.tsx';
import { formatEventTime, readEventSnapshot, type EventSnapshot } from './event-time.ts';

type Feedback = {
  message: string;
  error?: boolean;
  field?: 'rsvpStatus' | 'guestCount';
  foodItemId?: string;
  reload?: boolean;
  confirmedSave?: true;
  focus?: false;
};
type ResponseResult<View = OwnResponseView> = { view: View; snapshot: EventSnapshot }
  | { status: number; code?: string; message?: string; fields?: Record<string, string> };
type PaymentFeedback = Pick<Feedback, 'message' | 'error' | 'reload' | 'confirmedSave'> & {
  availability?: 'hidden' | 'read-only';
  focus?: false;
};
export type SnapshotAcceptance = 'accepted' | 'retry' | 'blocked';
const savedMessage = 'บันทึกคำตอบแล้ว';
const paymentSaved = 'บันทึกสถานะการชำระเงินแล้ว';

type Props = {
  eventId: string;
  eventStatus: EventStatus;
  csrfToken: string;
  refreshSession: () => void;
  onUnavailable: () => void;
  acceptSnapshot: (view: OwnResponseView, snapshot: EventSnapshot) => Promise<SnapshotAcceptance>;
  renderHeader: (view: OwnResponseView | null, refresh: EventRefreshState) => ReactNode;
};

function fromSaved(view: OwnResponseView): ResponseFields {
  return { status: view.response?.rsvpStatus ?? null, count: String(view.response?.guestCount || 1) };
}

async function requestResponse<View = OwnResponseView>(
  url: string, csrfToken: string, input?: RsvpInput | OwnPaymentInput, method = 'PUT',
): Promise<ResponseResult<View>> {
  try {
    const response = await fetch(url, {
      cache: 'no-store',
      redirect: 'error',
      ...(input && {
        method,
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
        body: JSON.stringify(input),
      }),
    });
    if (response.status === 401 || response.status === 404 || (!input && response.status === 403)) {
      return { status: response.status };
    }
    const snapshot = readEventSnapshot(response);
    const { data, error } = await response.json();
    if (response.ok && data) return { view: data, snapshot };
    return { status: response.status, code: error?.code, message: error?.message, fields: error?.fields };
  } catch {
    return { status: 0 };
  }
}

export function EventRsvp({ eventId, eventStatus, csrfToken, refreshSession, onUnavailable, acceptSnapshot, renderHeader }: Props) {
  const [view, setView] = useState<OwnResponseView | null>(null);
  const latestResponse = useRef<Extract<ResponseResult, { view: OwnResponseView }> | null>(null);
  const { draftEdits, setDraftEdits, foodEdits, setFoodEdits, pendingSaves, reconcileSavedResponse } = useEventResponseDraft();
  const active = useRef(false);
  const [headerRefresh, setHeaderRefresh] = useState<'loading' | 'ready' | 'failed' | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [paymentFeedback, setPaymentFeedback] = useState<PaymentFeedback | null>(null);
  const [confirm, setConfirm] = useState<{ input: RsvpInput; payment?: ResponsePreview } | null>(null);
  const [operation, setOperation] = useState<'response' | 'payment' | null>(null);
  const busy = operation !== null;
  const [loadingFailed, setLoadingFailed] = useState(false);
  const [closedByServer, setClosedByServer] = useState(false);
  const firstOption = useRef<HTMLInputElement>(null);
  const countField = useRef<HTMLInputElement>(null);
  const message = useRef<HTMLParagraphElement>(null);
  const paymentMessage = useRef<HTMLParagraphElement>(null);
  const confirmationTitle = useRef<HTMLHeadingElement>(null);
  const historyTitle = useRef<HTMLHeadingElement>(null);
  const retryResponse = useRef<HTMLButtonElement>(null);
  const recoverResponseFocus = useRef(false);
  const readOnly = useRef<HTMLParagraphElement>(null);
  const focusedControl = useRef<HTMLElement | null>(null);
  const eventUrl = '/api/events/' + encodeURIComponent(eventId);
  const url = eventUrl + '/my-response';
  const open = eventStatus === 'PUBLISHED' && !closedByServer;
  const terminal = eventStatus === 'COMPLETED' || eventStatus === 'CANCELLED';
  const previouslyOpen = useRef(open);
  const baseline = view && fromSaved(view);
  const draft = baseline && {
    status: draftEdits.status ?? (draftEdits.count !== undefined ? 'GOING' : baseline.status),
    count: draftEdits.count ?? baseline.count,
  };
  const lines = view?.food ? foodLines(view.food, foodEdits) : [];
  const foodEditsHidden = draft?.status === 'GOING' && view?.food === null && foodEdits.size > 0;

  useLayoutEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  const accept = useCallback(async (result: ResponseResult, fromRsvp = false): Promise<SnapshotAcceptance> => {
    if (!active.current) return 'blocked';
    if ('view' in result) {
      const accepted = await acceptSnapshot(result.view, result.snapshot);
      if (!active.current) return 'blocked';
      if (accepted !== 'accepted') return accepted;
      const current = latestResponse.current;
      if (current && (result.view.revision < current.view.revision
        || (result.view.revision === current.view.revision && (
          (result.snapshot?.serverTime ?? 0) < (current.snapshot?.serverTime ?? 0)
          || (result.view.payment && current.view.payment
            && result.view.payment.paymentRevision < current.view.payment.paymentRevision)
        )))) return 'accepted';
      latestResponse.current = result;
      setView(result.view);
      setClosedByServer(false);
      if (fromRsvp) {
        setPaymentFeedback((previous) => {
          if (!previous?.reload) return previous;
          return previous.confirmedSave ? { message: paymentSaved, focus: false } : null;
        });
      }
      return 'accepted';
    }
    if (result.status === 401) refreshSession();
    if (result.status === 404 || result.status === 403) onUnavailable();
    return 'blocked';
  }, [acceptSnapshot, onUnavailable, refreshSession]);

  const reconcile = useCallback(async (result: ResponseResult, fromRsvp = false) => {
    let accepted = await accept(result, fromRsvp);
    for (let reads = 0; reads < 2 && accepted === 'retry'; reads++) {
      accepted = await accept(await requestResponse(url, csrfToken), fromRsvp);
    }
    return accepted;
  }, [accept, csrfToken, url]);

  useLayoutEffect(() => {
    reconcileSavedResponse.current = async (view, snapshot) => {
      const accepted = await reconcile({ view, snapshot }, true);
      if (!active.current) return;
      if (accepted === 'accepted') setLoadingFailed(false);
      else setFeedback((current) => current ?? {
        message: savedMessage + ' กรุณาดูข้อมูลล่าสุด', confirmedSave: true, reload: true, focus: false,
      });
    };
    return () => { reconcileSavedResponse.current = null; };
  }, [reconcile, reconcileSavedResponse]);

  useEffect(() => {
    let active = true;
    void requestResponse(url, csrfToken).then(async (result) => {
      if (active && await accept(result, true) !== 'accepted' && active && !latestResponse.current) setLoadingFailed(true);
    });
    return () => { active = false; };
  }, [url, csrfToken, accept]);

  useLayoutEffect(() => {
    if (previouslyOpen.current && !open && focusedControl.current && !focusedControl.current.isConnected
      && document.activeElement === document.body) {
      (readOnly.current ?? historyTitle.current)?.focus();
    }
    previouslyOpen.current = open;
  }, [open]);

  useEffect(() => {
    if (confirm) confirmationTitle.current?.focus();
    else if (feedback?.field === 'guestCount' && countField.current) countField.current.focus();
    else if (feedback?.field === 'rsvpStatus' && firstOption.current) firstOption.current.focus();
    else if (feedback?.foodItemId) document.getElementById(foodQuantityId(feedback.foodItemId))?.focus();
    else if (feedback && feedback.focus !== false && !loadingFailed) {
      if (recoverResponseFocus.current && document.activeElement === document.body) historyTitle.current?.focus();
      else if (!recoverResponseFocus.current) message.current?.focus();
      recoverResponseFocus.current = false;
    }
  }, [confirm, feedback, loadingFailed]);

  useEffect(() => {
    if (paymentFeedback && paymentFeedback.focus !== false) paymentMessage.current?.focus();
  }, [paymentFeedback]);

  async function updatePayment(input?: OwnPaymentInput) {
    if (busy) return;
    setOperation('payment');
    try {
      const result = input
        ? await requestResponse(eventUrl + '/my-payment', csrfToken, input, 'PATCH')
        : await requestResponse(url, csrfToken);
      if ('view' in result && await reconcile(result) === 'accepted') {
        setPaymentFeedback({ message: input || paymentFeedback?.confirmedSave ? paymentSaved : 'โหลดสถานะการชำระเงินล่าสุดแล้ว' });
        return;
      }
      if (!('view' in result) && (result.status === 401 || result.status === 404)) {
        await accept(result);
        return;
      }
      if ((input && 'view' in result) || paymentFeedback?.confirmedSave) {
        setPaymentFeedback({ message: paymentSaved + ' กรุณาดูข้อมูลล่าสุด', reload: true, confirmedSave: true });
        return;
      }
      const code = 'view' in result ? undefined : result.code;
      const availability = code === 'PAYMENT_DISABLED' || code === 'PAYMENT_INELIGIBLE' ? 'hidden'
        : code === 'PAYMENT_CLOSED' ? 'read-only' : paymentFeedback?.availability;
      setPaymentFeedback({
        message: (!('view' in result) && result.message)
          || (input ? 'บันทึกสถานะการชำระเงินไม่สำเร็จ กรุณาดูข้อมูลล่าสุด' : 'โหลดสถานะล่าสุดไม่สำเร็จ กรุณาลองอีกครั้ง'),
        error: true, reload: true, availability,
      });
    } finally {
      setOperation(null);
    }
  }

  async function refresh(fromHeader = false) {
    if (busy) return;
    if (fromHeader) setHeaderRefresh('loading');
    recoverResponseFocus.current = !fromHeader && document.activeElement === retryResponse.current;
    setOperation('response');
    setConfirm(null);
    try {
      const result = await requestResponse(url, csrfToken);
      const accepted = await (fromHeader ? reconcile(result, true) : accept(result, true));
      if (fromHeader) setHeaderRefresh(accepted === 'accepted' ? 'ready' : 'failed');
      if (accepted === 'accepted') {
        setLoadingFailed(false);
        if (fromHeader) setFeedback(feedback?.confirmedSave ? { message: savedMessage, confirmedSave: true, focus: false } : null);
        else setFeedback(feedback?.confirmedSave
          ? { message: savedMessage, confirmedSave: true }
          : { message: terminal ? 'โหลดคำตอบล่าสุดแล้ว' : 'โหลดข้อมูลล่าสุดแล้ว กรุณาตรวจสอบคำตอบก่อนบันทึก' });
      } else if (!fromHeader) {
        setFeedback(feedback?.confirmedSave
          ? { message: savedMessage + ' แต่โหลดข้อมูลล่าสุดไม่สำเร็จ กรุณาลองอีกครั้ง', confirmedSave: true, reload: true }
          : { message: 'โหลดข้อมูลล่าสุดไม่สำเร็จ กรุณาลองอีกครั้ง', error: true, reload: true });
      }
    } finally {
      setOperation(null);
    }
  }

  async function save(input: RsvpInput) {
    pendingSaves.current++;
    setOperation('response');
    setConfirm(null);
    setFeedback(null);
    try {
      let result = await requestResponse(url, csrfToken, input);
      if ('view' in result) {
        setDraftEdits((current) => current === draftEdits ? {} : current);
        if (input.foodOrders || input.rsvpStatus !== 'GOING') {
          setFoodEdits((current) => current === foodEdits ? new Map() : current);
        }
        if (!active.current) {
          await reconcileSavedResponse.current?.(result.view, result.snapshot);
          return;
        }
        const accepted = await reconcile(result, true);
        setFeedback(accepted === 'accepted'
          ? { message: savedMessage, confirmedSave: true }
          : { message: savedMessage + ' กรุณาดูข้อมูลล่าสุด', confirmedSave: true, reload: true });
        return;
      }
      if (!active.current) return;
      if (result.status === 401 || result.status === 404) {
        await accept(result);
        return;
      }
      if (result.code === 'PAYMENT_RESET_REQUIRED') {
        const review = await requestResponse<ResponsePreview>(url + '/preview', csrfToken, input, 'POST');
        if ('view' in review) {
          if (review.view.confirmationToken) setConfirm({ input, payment: review.view });
          else setFeedback({ message: 'ข้อมูลที่ตรวจสอบเปลี่ยนแล้ว กรุณาตรวจสอบข้อมูลล่าสุด', error: true, reload: true });
          return;
        }
        if (review.status === 401 || review.status === 404) {
          await accept(review);
          return;
        }
        result = review;
      }
      if (result.code === 'CONFIRMATION_REQUIRED') {
        setConfirm({ input });
        return;
      }
      const reload = result.code === 'STALE_REVISION' || result.code === 'STALE_CONFIRMATION' || result.code === 'CAPACITY_EXCEEDED'
        || result.code === 'RESPONSES_CLOSED' || result.code === 'VALIDATION_FAILED' || result.code === 'INVALID_MENU';
      if (result.code === 'RESPONSES_CLOSED') {
        setClosedByServer(true);
        await accept(await requestResponse(url, csrfToken), true);
      }
      const field = result.fields?.guestCount ? 'guestCount' : result.fields?.rsvpStatus ? 'rsvpStatus' : undefined;
      setFeedback({
        message: (field ? result.fields?.[field] : result.fields?.foodOrders ?? result.message) ?? 'บันทึกคำตอบไม่สำเร็จ กรุณาลองอีกครั้ง',
        error: true, field, reload,
      });
    } finally {
      pendingSaves.current--;
      setOperation(null);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || !view || !open || busy || confirm || feedback?.reload) return;
    const { status, count } = draft;
    if (!status) {
      setFeedback({ message: 'กรุณาเลือกคำตอบ', error: true, field: 'rsvpStatus' });
      return;
    }
    const guestCount = status === 'GOING' ? Number(count) : 0;
    if (status === 'GOING') {
      let error: string | undefined;
      if (!/^[0-9]+$/.test(count) || !Number.isSafeInteger(guestCount) || guestCount < 1) {
        error = 'กรุณาใส่จำนวนเต็มตั้งแต่ 1 คนขึ้นไป';
      } else if (!view.allowAdditionalGuests && guestCount !== 1) {
        error = 'นัดหมายนี้รับเฉพาะตัวคุณ กรุณาระบุ 1 คน';
      } else if (view.maxGuestsPerResponse !== null && guestCount > view.maxGuestsPerResponse) {
        error = 'เลือกได้สูงสุด ' + view.maxGuestsPerResponse + ' คนต่อคำตอบ';
      }
      if (error) {
        setFeedback({ message: error, error: true, field: 'guestCount' });
        return;
      }
      if (guestCount > view.maxHeadcount) {
        setFeedback({ message: 'จำนวนคนเกินที่นั่งที่เหลือ', error: true, field: 'guestCount', reload: true });
        return;
      }
    }
    const input: RsvpInput = { rsvpStatus: status, guestCount, expectedRevision: view.expectedRevision };
    if (status === 'GOING' && view.food && foodEdits.size > 0) {
      input.expectedEventRevision = view.revision;
      input.foodOrders = [];
      for (const { item, quantity, notes, savedQuantity, pendingNoteWithoutOrder } of lines) {
        if (pendingNoteWithoutOrder) {
          setFeedback({
            message: item.isActive ? 'เลือกเมนูนี้อีกครั้งหรือลบหมายเหตุที่ยังไม่ได้บันทึก'
              : 'ลบหมายเหตุที่ยังไม่ได้บันทึกสำหรับเมนูที่ปิดขายแล้ว',
            error: true, foodItemId: item.id,
          });
          return;
        }
        const value = quantityNumber(quantity);
        if (value === null || (!item.isActive && value > savedQuantity)) {
          setFeedback({
            message: value === null ? 'กรุณาใส่จำนวนเต็มตั้งแต่ 0 ขึ้นไป' : 'เมนูที่ปิดขายแล้วลดจำนวนหรือนำออกได้เท่านั้น',
            error: true, foodItemId: item.id,
          });
          return;
        }
        if (value > 0) input.foodOrders.push({ menuItemId: item.id, quantity: value, notes: notes || null });
      }
    }
    void save(input);
  }

  const header = renderHeader(view, {
    onRefresh: () => void refresh(true),
    disabled: busy || (!view && !loadingFailed),
    announcement: headerRefresh === 'loading' ? 'กำลังอัปเดตข้อมูล…'
      : headerRefresh === 'ready' ? 'อัปเดตข้อมูลแล้ว' : '',
    error: headerRefresh === 'failed' ? 'อัปเดตข้อมูลไม่สำเร็จ ลองกดดูข้อมูลล่าสุดอีกครั้ง' : undefined,
  });

  if (!view || !draft) return (
    <div className="rsvp-stack">
      {header}
      {busy || !loadingFailed
        ? <p role="status">กำลังโหลดคำตอบของคุณ</p>
        : <p className="access-notice" role="alert">{feedback?.message ?? 'โหลดคำตอบไม่สำเร็จ กรุณาลองอีกครั้ง'}</p>}
      {loadingFailed && <button type="button" ref={retryResponse} aria-disabled={busy || undefined}
        onClick={() => void refresh()}>ลองอีกครั้ง</button>}
    </div>
  );

  const { response, summary, maxHeadcount } = view;
  const hidePayment = paymentFeedback?.availability === 'hidden';
  const payment = hidePayment ? null : view.payment;
  const feedbackMessage = (
    <p id="rsvp-message" ref={message} tabIndex={-1} role={feedback?.error ? 'alert' : 'status'}
      className={feedback?.error ? 'rsvp-error' : undefined}>{operation === 'response' && headerRefresh !== 'loading' ? 'กำลังบันทึกหรือโหลดคำตอบ' : feedback?.message}</p>
  );
  const refreshAction = (
    <button className="rsvp-secondary" type="button" disabled={busy} onClick={() => void refresh()}>ดูข้อมูลล่าสุด</button>
  );
  const paymentFeedbackMessage = (
    <p ref={paymentMessage} tabIndex={-1} role={paymentFeedback?.error && operation !== 'payment' ? 'alert' : 'status'}
      className={paymentFeedback?.error && operation !== 'payment' ? 'rsvp-error' : undefined}>
      {operation === 'payment' ? 'กำลังบันทึกหรือโหลดสถานะการชำระเงิน' : paymentFeedback?.message}
    </p>
  );
  const paymentRefresh = paymentFeedback?.reload && (
    <button className="rsvp-secondary" type="button" disabled={busy}
      onClick={() => void updatePayment()}>ดูข้อมูลล่าสุด</button>
  );

  function change<Field extends keyof ResponseFields>(field: Field, value: ResponseFields[Field]) {
    const saving = pendingSaves.current > 0;
    setDraftEdits((previous) => {
      const edits = { ...previous };
      const overridesHeadcountIntent = field === 'status' && previous.count !== undefined && value !== 'GOING';
      if (value === baseline?.[field] && !overridesHeadcountIntent && !saving) delete edits[field];
      else edits[field] = value;
      return edits;
    });
    setConfirm(null);
    if (!feedback?.reload) setFeedback(null);
  }

  function changeFood(line: (typeof lines)[number], field: 'quantity' | 'notes', value: string) {
    const saving = pendingSaves.current > 0;
    setFoodEdits((previous) => {
      const edits = new Map(previous);
      const edit = { ...edits.get(line.item.id), item: line.item };
      const saved = field === 'quantity' ? String(line.savedQuantity) : line.savedNotes;
      if (value === saved && !saving) delete edit[field];
      else edit[field] = value;
      if (edit.quantity === undefined && edit.notes === undefined) edits.delete(line.item.id);
      else edits.set(line.item.id, edit);
      return edits;
    });
    if (!feedback?.reload) setFeedback(null);
  }

  return (
    <div className="rsvp-stack">
      {header}
      <p className="sr-only" role="status" aria-label="สถานะการตอบรับ">
        {!open && !terminal && 'ปิดรับคำตอบแล้ว ดูคำตอบที่บันทึกไว้ได้'}
      </p>
      <div className="rsvp-stack">
        <p id="rsvp-seats">
          {summary.goingCount === null ? 'ยอดผู้เข้าร่วมเกินช่วงที่แสดงได้' :
            summary.goingCount + ' คน จาก ' + summary.goingAccountCount + ' บัญชี'}
          {summary.maxParticipants !== null && <> · รับสูงสุด {summary.maxParticipants} คน</>}
          {summary.maxParticipants === null && <> · ไม่จำกัดคนทั้งนัดหมาย</>}
        </p>
      </div>

      <section className="rsvp-surface rsvp-stack" aria-labelledby="rsvp-saved">
        <h2 id="rsvp-saved" ref={historyTitle} tabIndex={-1}>คำตอบล่าสุดของคุณ</h2>
        <p>{response ? rsvpLabels[response.rsvpStatus] + (response.rsvpStatus === 'GOING' ? ' · ' + response.guestCount + ' คน' : '') : 'ยังไม่ได้ตอบรับ'}</p>
        {response?.rsvpStatus === 'GOING' && view.food && <SavedFood food={view.food} />}
        {!hidePayment && view.paymentResetAt && <p className="access-notice" role="status">
          สถานะการชำระเงินเปลี่ยนเป็นยังไม่จ่าย เนื่องจากข้อมูลที่ใช้คำนวณยอดชำระเปลี่ยนไป
        </p>}
        {response && <p className="rsvp-muted">ส่งครั้งแรก {formatEventTime(response.createdAt)} · แก้ไขล่าสุด {formatEventTime(response.updatedAt)}</p>}
      </section>

      {terminal ? feedback && <div className="rsvp-stack">
        {feedbackMessage}
        {feedback.reload && <div className="draft-actions">{refreshAction}</div>}
      </div> : <form className="rsvp-surface rsvp-stack" aria-labelledby="rsvp-title" noValidate onSubmit={submit}
        onFocusCapture={(event) => { focusedControl.current = event.target; }}
        onBlurCapture={(event) => {
          const target = event.target;
          queueMicrotask(() => {
            if (focusedControl.current === target && target.isConnected && document.activeElement !== target) {
              focusedControl.current = null;
            }
          });
        }}>
        <h2 id="rsvp-title">ตอบรับนัดหมาย</h2>
        {open ? (
          <>
            <fieldset className="rsvp-options" disabled={busy || Boolean(confirm)}
              aria-describedby={feedback?.field === 'rsvpStatus' ? 'rsvp-message' : undefined}>
              <legend>คุณจะเข้าร่วมหรือไม่</legend>
              {Object.entries(rsvpLabels).map(([status, label]) => (
                <label key={status}>
                  <input type="radio" name="rsvp" value={status} ref={status === 'GOING' ? firstOption : undefined}
                    checked={draft.status === status} onChange={() => change('status', status as RsvpStatus)} />
                  {label}
                </label>
              ))}
            </fieldset>
            {draft.status === 'GOING' && (
              <div className="rsvp-stack">
                <label htmlFor="rsvp-count">จำนวนคนรวมตัวคุณ</label>
                <input className="rsvp-count" id="rsvp-count" ref={countField} type="number" inputMode="numeric"
                  min={1} max={Math.max(1, maxHeadcount)} step={1} value={draft.count}
                  disabled={busy || Boolean(confirm)} readOnly={!view.allowAdditionalGuests && draft.count === '1'}
                  aria-invalid={feedback?.field === 'guestCount' || undefined}
                  aria-describedby={'rsvp-seats rsvp-limit' + (feedback?.field === 'guestCount' ? ' rsvp-message' : '')}
                  onChange={(event) => change('count', event.currentTarget.value)} />
                {!view.allowAdditionalGuests && <p>นัดหมายนี้รับเฉพาะตัวคุณ</p>}
                {view.allowAdditionalGuests && view.maxGuestsPerResponse !== null &&
                  <p className="rsvp-muted">กำหนดไว้สูงสุด {view.maxGuestsPerResponse} คนต่อคำตอบ</p>}
                <p className="rsvp-muted" id="rsvp-limit">{maxHeadcount === 0 ? 'ไม่มีที่นั่งเหลือสำหรับคำตอบของคุณ'
                  : maxHeadcount === Number.MAX_SAFE_INTEGER ? 'จำนวนคนนี้รวมตัวคุณด้วย' : 'เลือกได้สูงสุด ' + maxHeadcount + ' คนในตอนนี้'}</p>
              </div>
            )}
            {draft.status === 'GOING' && view.food && <FoodFields lines={lines} disabled={busy || Boolean(confirm)}
              invalidId={feedback?.foodItemId} onChange={changeFood} />}
            {foodEditsHidden && <p className="rsvp-muted">รายการอาหารที่แก้ไขยังไม่ได้บันทึก คุณบันทึกได้เมื่อเปิดให้สั่งอาหารอีกครั้ง</p>}
            {draft.status && draft.status !== 'GOING' &&
              <p className="rsvp-muted">คำตอบนี้จะไม่ถูกนับในยอดคน อาหาร และการชำระเงิน</p>}
            {draft.status !== 'GOING' && (draftEdits.count !== undefined || foodEdits.size > 0) &&
              <p className="rsvp-muted">ยังมีการแก้ไขจำนวนคนหรือรายการอาหาร เลือกเข้าร่วมเพื่อตรวจสอบ</p>}
          </>
        ) : <p className="access-notice" tabIndex={-1} ref={readOnly}>ดูคำตอบที่บันทึกไว้ได้</p>}

        {confirm && open && (
          <div className="access-notice rsvp-stack" role="group" aria-labelledby="rsvp-confirmation">
            <h3 id="rsvp-confirmation" tabIndex={-1} ref={confirmationTitle}>
              {confirm.payment ? 'ตรวจสอบผลต่อการชำระเงิน' : 'ยืนยันการล้างรายการอาหาร'}
            </h3>
            {confirm.payment && <>
              {confirm.payment.amount && <Amount amount={confirm.payment.amount} />}
              <p>{confirm.payment.resetsPaid
                ? 'การเปลี่ยนครั้งนี้จะเปลี่ยนสถานะการชำระเงินเป็นยังไม่จ่าย'
                : 'ข้อมูลที่ใช้คำนวณยอดชำระจะเปลี่ยน สถานะยังไม่จ่ายจะคงเดิม'}</p>
            </>}
            {(!confirm.payment || confirm.payment.removesOrders) &&
              <p>การเปลี่ยนคำตอบครั้งนี้จะล้างรายการอาหารที่คุณบันทึกไว้</p>}
            <div className="draft-actions">
              <button className={confirm.payment && !confirm.payment.removesOrders ? undefined : 'menu-danger'}
                type="button" onClick={() => void save({
                  ...confirm.input,
                  confirmOrderRemoval: !confirm.payment || confirm.payment.removesOrders,
                  confirmationToken: confirm.payment?.confirmationToken ?? undefined,
                })}>{confirm.payment ? 'ยืนยันและบันทึกคำตอบ' : 'ล้างรายการอาหารและบันทึก'}</button>
              <button className="rsvp-secondary" type="button" onClick={() => {
                setConfirm(null);
                setFeedback({ message: 'คงคำตอบและรายการอาหารเดิมไว้' });
              }}>ยกเลิก</button>
            </div>
          </div>
        )}

        {feedbackMessage}
        <div className="draft-actions">
          {open && !confirm && <button type="submit" disabled={busy || feedback?.reload}>บันทึกคำตอบ</button>}
          {(!open || feedback?.reload || foodEditsHidden) && refreshAction}
        </div>
      </form>}
      {payment ? <section className="rsvp-surface rsvp-stack" aria-labelledby="rsvp-payment">
        <h2 id="rsvp-payment">สถานะการชำระเงินของคุณ</h2>
        <p><strong>{payment.isPaid ? 'จ่ายแล้ว' : 'ยังไม่จ่าย'}</strong></p>
        <p className="rsvp-muted">สถานะนี้มาจากการแจ้งของคุณเอง ระบบไม่ได้รับหรือยืนยันการโอนเงิน</p>
        {paymentFeedbackMessage}
        <div className="draft-actions">
          {canReportPayment(eventStatus) && canReportPayment(view.effectiveStatus) && paymentFeedback?.availability !== 'read-only' &&
            <button className="rsvp-secondary" type="button" disabled={busy || Boolean(confirm) || paymentFeedback?.reload}
              onClick={() => void updatePayment({ isPaid: !payment.isPaid, paymentRevision: payment.paymentRevision })}>
              {payment.isPaid ? 'แจ้งว่ายังไม่จ่าย' : 'แจ้งว่าจ่ายแล้ว'}
            </button>}
          {paymentRefresh}
        </div>
      </section> : paymentFeedback && (
        <div className="rsvp-stack" role="group" aria-label="การอัปเดตสถานะการชำระเงิน">
          {paymentFeedbackMessage}
          {paymentRefresh && <div className="draft-actions">{paymentRefresh}</div>}
        </div>
      )}
    </div>
  );
}
