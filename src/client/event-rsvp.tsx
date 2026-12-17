import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import {
  canReportPayment, rsvpLabels, type OwnPaymentInput, type OwnResponseView, type ResponsePreview, type RsvpInput,
} from '../shared/event-response.ts';
import type { EventStatus, RsvpStatus } from '../shared/my-events.ts';
import { Amount, EmptyOrderSummary, FoodFields, SavedFood, foodLines, foodQuantityId } from './event-rsvp-food.tsx';
import { quantityNumber, RsvpQuantity } from './rsvp-quantity.tsx';
import { EventViewNavigation, type EventRefreshState } from './event-header.tsx';
import { useEventResponseDraft, type ResponseFields, type ResponseSaveFeedback } from './event-response-draft.tsx';
import { formatEventTime, readEventSnapshot, type EventSnapshot } from './event-time.ts';

type Feedback = ResponseSaveFeedback & {
  field?: 'rsvpStatus' | 'guestCount';
  foodItemId?: string;
  focus?: false;
};
type ResponseResult<View = OwnResponseView> = { view: View; snapshot: EventSnapshot }
  | { status: number; code?: string; message?: string; fields?: Record<string, string> };
type PaymentFeedback = Pick<Feedback, 'message' | 'error' | 'reload' | 'confirmedSave'> & {
  availability?: 'hidden' | 'read-only';
  focus?: false;
};
export type SnapshotAcceptance = 'accepted' | 'retry' | 'blocked';
const editableRsvpLabels = { GOING: 'ไป', MAYBE: 'ยังไม่แน่ใจ', NOT_GOING: 'ไม่ไป' } satisfies Record<RsvpStatus, string>;
const savedMessage = 'บันทึกคำตอบแล้ว';
const paymentSaved = 'บันทึกสถานะการชำระเงินแล้ว';

type Props = {
  eventId: string;
  eventPath: string;
  homePath: string;
  eventStatus: EventStatus;
  csrfToken: string;
  refreshSession: () => void;
  onUnavailable: () => void;
  acceptSnapshot: (view: OwnResponseView, snapshot: EventSnapshot) => Promise<SnapshotAcceptance>;
  renderHeader: (view: OwnResponseView | null, refresh: EventRefreshState) => ReactNode;
};

function fromSaved(view: OwnResponseView): ResponseFields {
  return {
    status: view.response?.rsvpStatus ?? null,
    additionalGuests: String(Math.max(0, (view.response?.guestCount ?? 0) - 1)),
  };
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

export function EventRsvp({ eventId, eventPath, homePath, eventStatus, csrfToken, refreshSession, onUnavailable, acceptSnapshot, renderHeader }: Props) {
  const [view, setView] = useState<OwnResponseView | null>(null);
  const latestResponse = useRef<Extract<ResponseResult, { view: OwnResponseView }> | null>(null);
  const {
    draft: { editing, fields: draftEdits, food: foodEdits }, setDraft, saving, savePending, beginSave, endSave,
    reconcileSavedResponse, detachedSaveFeedback, setDetachedSaveFeedback, recoveryFeedback, setRecoveryFeedback,
    closedByServer, setClosedByServer, recoverSaveAccess,
  } = useEventResponseDraft();
  const active = useRef(false);
  const [headerRefresh, setHeaderRefresh] = useState<'loading' | 'ready' | 'failed' | null>(null);
  const [localFeedback, setFeedback] = useState<Feedback | null>(null);
  const feedback: Feedback | null = localFeedback ?? recoveryFeedback;
  const awaitingSavedSnapshot = Boolean(feedback?.confirmedSave && feedback.reload);
  const [paymentFeedback, setPaymentFeedback] = useState<PaymentFeedback | null>(null);
  const [confirm, setConfirm] = useState<{ input: RsvpInput; payment?: ResponsePreview } | null>(null);
  const [operation, setOperation] = useState<'response' | 'payment' | null>(null);
  const busy = operation !== null;
  const [loadingFailed, setLoadingFailed] = useState(false);
  const firstOption = useRef<HTMLInputElement>(null);
  const countField = useRef<HTMLInputElement>(null);
  const message = useRef<HTMLParagraphElement>(null);
  const paymentMessage = useRef<HTMLParagraphElement>(null);
  const confirmationTitle = useRef<HTMLHeadingElement>(null);
  const historyTitle = useRef<HTMLHeadingElement>(null);
  const editorTitle = useRef<HTMLHeadingElement>(null);
  const editAction = useRef<HTMLButtonElement>(null);
  const editFocus = useRef<'editor' | 'summary'>(null);
  const retryResponse = useRef<HTMLButtonElement>(null);
  const recoverResponseFocus = useRef(false);
  const readOnly = useRef<HTMLParagraphElement>(null);
  const focusedControl = useRef<HTMLElement | null>(null);
  const eventUrl = '/api/events/' + encodeURIComponent(eventId);
  const url = eventUrl + '/my-response';
  const open = eventStatus === 'PUBLISHED' && !closedByServer;
  const terminal = eventStatus === 'COMPLETED' || eventStatus === 'CANCELLED';
  const hasDraft = Object.keys(draftEdits).length > 0 || foodEdits.size > 0;
  const showEditor = open && !awaitingSavedSnapshot ? !view?.response || editing || savePending : hasDraft;
  const previouslyOpen = useRef(open);
  const baseline = view && fromSaved(view);
  const draft = baseline && {
    status: draftEdits.status ?? (draftEdits.additionalGuests !== undefined ? 'GOING' : baseline.status),
    additionalGuests: draftEdits.additionalGuests ?? baseline.additionalGuests,
  };
  const going = draft?.status === 'GOING';
  const maxHeadcount = view?.maxHeadcount ?? 0;
  const maxAdditionalGuests = Math.max(0, maxHeadcount - 1);
  const showGuestLimit = maxHeadcount > 0 && maxHeadcount < Number.MAX_SAFE_INTEGER;
  const additionalGuests = quantityNumber(draft?.additionalGuests ?? '');
  const headcount = additionalGuests !== null && additionalGuests < Number.MAX_SAFE_INTEGER ? additionalGuests + 1 : null;
  const guestError = going && view ? (
    maxHeadcount === 0 ? 'ไม่มีที่นั่งเหลือสำหรับคำตอบของคุณ'
      : !view.allowAdditionalGuests && additionalGuests !== 0 ? 'นัดหมายนี้รับเฉพาะตัวคุณ กรุณาเลือกไปคนเดียว'
        : headcount === null ? 'กรุณาใส่จำนวนผู้ติดตามเป็นจำนวนเต็มตั้งแต่ 0 ขึ้นไป'
          : headcount > maxHeadcount ? 'จำนวนคนเกินที่นั่งหรือจำนวนผู้ติดตามที่กำหนด' : undefined
  ) : undefined;
  const inputsDisabled = !open || busy || awaitingSavedSnapshot || Boolean(confirm);
  const lines = view?.food ? foodLines(view.food, foodEdits) : [];
  const invalidFood = going && lines.some(({ quantityError }) => quantityError);
  const saveHint = feedback?.reload ? 'ดูข้อมูลล่าสุดก่อนบันทึกอีกครั้ง'
    : draft && !draft.status ? 'เลือกคำตอบก่อนบันทึก'
      : going && maxHeadcount === 0 ? 'เลือกยังไม่แน่ใจหรือไม่ไปเพื่อบันทึก'
        : guestError || invalidFood ? 'แก้ไขจำนวนให้ตรงตามเงื่อนไขก่อนบันทึก' : '';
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
      if (result.view.effectiveStatus !== 'PUBLISHED') setClosedByServer(false);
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
  }, [acceptSnapshot, onUnavailable, refreshSession, setClosedByServer]);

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
      if (!active.current) return false;
      if (accepted === 'accepted') {
        setLoadingFailed(false);
        setFeedback({ message: savedMessage, confirmedSave: true });
      } else {
        const next = { message: savedMessage + ' กรุณาดูข้อมูลล่าสุด', confirmedSave: true, reload: true } as const;
        setRecoveryFeedback(next);
        setFeedback(next);
      }
      return true;
    };
    return () => { reconcileSavedResponse.current = null; };
  }, [reconcile, reconcileSavedResponse, setRecoveryFeedback]);

  useEffect(() => {
    if (view && detachedSaveFeedback) {
      setFeedback({ ...detachedSaveFeedback, focus: false });
      setDetachedSaveFeedback(null);
    }
  }, [view, detachedSaveFeedback, setDetachedSaveFeedback]);

  useEffect(() => {
    let active = true;
    void requestResponse(url, csrfToken).then(async (result) => {
      if (active && await accept(result, true) !== 'accepted' && active && !latestResponse.current) setLoadingFailed(true);
    });
    return () => { active = false; };
  }, [url, csrfToken, accept]);

  useLayoutEffect(() => {
    if (!open && editing) setDraft((current) => ({ ...current, editing: false }));
    if (previouslyOpen.current && !open) {
      setConfirm(null);
      const control = focusedControl.current;
      if (control && (document.activeElement === document.body || (document.activeElement === control && control.matches(':disabled')))) {
        (editorTitle.current ?? readOnly.current ?? historyTitle.current)?.focus();
      }
    }
    previouslyOpen.current = open;
  }, [editing, open, setDraft]);

  useLayoutEffect(() => {
    const target = editFocus.current === 'editor' ? editorTitle.current
      : editFocus.current === 'summary' ? editAction.current ?? historyTitle.current : null;
    if (target) {
      target.focus();
      editFocus.current = null;
    }
  }, [showEditor]);

  useEffect(() => {
    if (savePending) return;
    if (confirm) confirmationTitle.current?.focus();
    else if (localFeedback?.field === 'guestCount' && countField.current && !countField.current.disabled) countField.current.focus();
    else if (localFeedback?.field === 'rsvpStatus' && firstOption.current && !firstOption.current.disabled) firstOption.current.focus();
    else if (localFeedback?.foodItemId) document.getElementById(foodQuantityId(localFeedback.foodItemId))?.focus();
    else if (localFeedback && localFeedback.focus !== false && !loadingFailed) {
      if (recoverResponseFocus.current && document.activeElement === document.body) (historyTitle.current ?? editorTitle.current)?.focus();
      else if (!recoverResponseFocus.current) message.current?.focus();
      recoverResponseFocus.current = false;
    }
  }, [confirm, localFeedback, loadingFailed, savePending]);

  useEffect(() => {
    if (paymentFeedback && paymentFeedback.focus !== false) paymentMessage.current?.focus();
  }, [paymentFeedback]);

  async function updatePayment(input?: OwnPaymentInput) {
    if (busy || saving.current) return;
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
    if (busy || saving.current) return;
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
        setClosedByServer(false);
        setRecoveryFeedback(null);
        const review = terminal ? 'โหลดคำตอบล่าสุดแล้ว' : 'โหลดข้อมูลล่าสุดแล้ว กรุณาตรวจสอบคำตอบก่อนบันทึก';
        if (feedback?.confirmedSave) setFeedback({ message: savedMessage, confirmedSave: true, focus: fromHeader ? false : undefined });
        else setFeedback(!fromHeader || feedback?.reload
          ? { message: review, focus: fromHeader ? false : undefined }
          : null);
      } else if (!fromHeader) {
        const next = feedback?.confirmedSave
          ? { message: savedMessage + ' แต่โหลดข้อมูลล่าสุดไม่สำเร็จ กรุณาลองอีกครั้ง', confirmedSave: true, reload: true } as const
          : { message: 'โหลดข้อมูลล่าสุดไม่สำเร็จ กรุณาลองอีกครั้ง', error: true, reload: true };
        if (feedback?.reload) setRecoveryFeedback(next);
        setFeedback(next);
      }
    } finally {
      setOperation(null);
    }
  }

  async function save(input: RsvpInput) {
    if (busy || !beginSave()) return;
    function reportFeedback(next: Feedback) {
      if (next.reload) setRecoveryFeedback(next);
      if (active.current) setFeedback(next);
      else if (!next.reload) setDetachedSaveFeedback(next);
    }
    function reviewAfterReturning() {
      reportFeedback({ message: 'กรุณาตรวจสอบคำตอบและบันทึกอีกครั้งเพื่อยืนยันการเปลี่ยนแปลง' });
    }
    setOperation('response');
    setConfirm(null);
    setFeedback(null);
    try {
      let result = await requestResponse(url, csrfToken, input);
      if ('view' in result) {
        setDraft((current) => {
          const fields = current.fields === draftEdits ? {} : current.fields;
          const food = current.food === foodEdits && (input.foodOrders || input.rsvpStatus !== 'GOING')
            ? new Map() : current.food;
          return { fields, food, editing: Object.keys(fields).length > 0 || food.size > 0 };
        });
        if (active.current) {
          const accepted = await reconcile(result, true);
          if (active.current) {
            reportFeedback(accepted === 'accepted'
              ? { message: savedMessage, confirmedSave: true }
              : { message: savedMessage + ' กรุณาดูข้อมูลล่าสุด', confirmedSave: true, reload: true });
            return;
          }
        }
        if (!(await reconcileSavedResponse.current?.(result.view, result.snapshot))) {
          setDetachedSaveFeedback({ message: savedMessage, confirmedSave: true });
        }
        return;
      }
      if (result.status === 401 || result.status === 404) {
        recoverSaveAccess(result.status);
        return;
      }
      if (result.code === 'PAYMENT_RESET_REQUIRED') {
        if (!active.current) {
          reviewAfterReturning();
          return;
        }
        const review = await requestResponse<ResponsePreview>(url + '/preview', csrfToken, input, 'POST');
        if ('view' in review) {
          if (!active.current) reviewAfterReturning();
          else if (review.view.confirmationToken) setConfirm({ input, payment: review.view });
          else reportFeedback({ message: 'ข้อมูลที่ตรวจสอบเปลี่ยนแล้ว กรุณาตรวจสอบข้อมูลล่าสุด', error: true, reload: true });
          return;
        }
        if (review.status === 401 || review.status === 404) {
          recoverSaveAccess(review.status);
          return;
        }
        result = review;
      }
      if (result.code === 'CONFIRMATION_REQUIRED') {
        if (active.current) setConfirm({ input });
        else reviewAfterReturning();
        return;
      }
      const reload = result.code === 'STALE_REVISION' || result.code === 'STALE_CONFIRMATION' || result.code === 'CAPACITY_EXCEEDED'
        || result.code === 'RESPONSES_CLOSED' || result.code === 'VALIDATION_FAILED' || result.code === 'INVALID_MENU';
      if (result.code === 'RESPONSES_CLOSED') {
        setClosedByServer(true);
        if (active.current) await accept(await requestResponse(url, csrfToken), true);
      }
      const field = result.fields?.guestCount ? 'guestCount' : result.fields?.rsvpStatus ? 'rsvpStatus' : undefined;
      reportFeedback({
        message: (field ? result.fields?.[field] : result.fields?.foodOrders ?? result.message) ?? 'บันทึกคำตอบไม่สำเร็จ กรุณาลองอีกครั้ง',
        error: true, field, reload,
      });
    } finally {
      endSave();
      setOperation(null);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft?.status || !view || inputsDisabled || saving.current || feedback?.reload || guestError || invalidFood) return;
    const { status } = draft;
    const guestCount = status === 'GOING' ? headcount : 0;
    if (guestCount === null) return;
    const input: RsvpInput = { rsvpStatus: status, guestCount, expectedRevision: view.expectedRevision };
    if (status === 'GOING' && view.food && foodEdits.size > 0) {
      input.expectedEventRevision = view.revision;
      input.foodOrders = [];
      for (const { item, value, notes, pendingNoteWithoutOrder } of lines) {
        if (pendingNoteWithoutOrder) {
          setFeedback({
            message: item.isActive ? 'เลือกเมนูนี้อีกครั้งหรือลบหมายเหตุที่ยังไม่ได้บันทึก'
              : 'ลบหมายเหตุที่ยังไม่ได้บันทึกสำหรับเมนูที่ปิดขายแล้ว',
            error: true, foodItemId: item.id,
          });
          return;
        }
        if (value === null) return;
        if (value > 0) input.foodOrders.push({ menuItemId: item.id, quantity: value, notes: notes || null });
      }
    }
    void save(input);
  }

  const header = renderHeader(view, {
    onRefresh: () => void refresh(true),
    disabled: busy || savePending || (!view && !loadingFailed),
    announcement: headerRefresh === 'loading' ? 'กำลังอัปเดตข้อมูล…'
      : headerRefresh === 'ready' ? 'อัปเดตข้อมูลแล้ว' : '',
    error: headerRefresh === 'failed' ? 'อัปเดตข้อมูลไม่สำเร็จ ลองกดดูข้อมูลล่าสุดอีกครั้ง' : undefined,
  });

  if (!view || !draft) return (
    <div className="rsvp-stack">
      {header}
      <EventViewNavigation eventPath={eventPath} homePath={homePath} view="response">
        {busy || !loadingFailed
          ? <p role="status">กำลังโหลดคำตอบของคุณ</p>
          : <p className="access-notice" role="alert">{feedback?.message ?? 'โหลดคำตอบไม่สำเร็จ กรุณาลองอีกครั้ง'}</p>}
        {loadingFailed && <button type="button" ref={retryResponse} aria-disabled={busy || undefined}
          onClick={() => void refresh()}>ลองอีกครั้ง</button>}
      </EventViewNavigation>
    </div>
  );

  const { response, summary } = view;
  const hidePayment = paymentFeedback?.availability === 'hidden';
  const payment = hidePayment ? null : view.payment;
  const showPaymentReset = !hidePayment && view.paymentResetAt;
  const feedbackMessage = (
    <p id="rsvp-message" aria-label="สถานะการบันทึกคำตอบ" ref={message} tabIndex={-1} role={feedback?.error && !savePending ? 'alert' : 'status'}
      className={feedback?.error && !savePending ? 'rsvp-error'
        : feedback?.confirmedSave && !feedback.reload && !savePending && !busy ? 'rsvp-confirmed' : undefined}>
      <span id="rsvp-message-text">{savePending ? 'กำลังบันทึกคำตอบ…'
        : operation === 'response' && headerRefresh !== 'loading' ? 'กำลังโหลดคำตอบ…' : feedback?.message}</span>
    </p>
  );
  const refreshAction = (
    <button className="rsvp-secondary" type="button" disabled={busy || savePending} onClick={() => void refresh()}>ดูข้อมูลล่าสุด</button>
  );
  const paymentFeedbackMessage = (
    <p ref={paymentMessage} tabIndex={-1} role={paymentFeedback?.error && operation !== 'payment' ? 'alert' : 'status'}
      className={paymentFeedback?.error && operation !== 'payment' ? 'rsvp-error' : undefined}>
      {operation === 'payment' ? 'กำลังบันทึกหรือโหลดสถานะการชำระเงิน' : paymentFeedback?.message}
    </p>
  );
  const paymentRefresh = paymentFeedback?.reload && (
    <button className="rsvp-secondary" type="button" disabled={busy || savePending}
      onClick={() => void updatePayment()}>ดูข้อมูลล่าสุด</button>
  );

  function change<Field extends keyof ResponseFields>(field: Field, value: ResponseFields[Field]) {
    const duringSave = saving.current;
    setDraft((previous) => {
      const fields = { ...previous.fields };
      const overridesHeadcountIntent = field === 'status' && fields.additionalGuests !== undefined && value !== 'GOING';
      if (value === baseline?.[field] && !overridesHeadcountIntent && !duringSave) delete fields[field];
      else fields[field] = value;
      return { ...previous, fields };
    });
    setConfirm(null);
    if (!feedback?.reload) setFeedback(null);
  }

  function changeFood(line: (typeof lines)[number], field: 'quantity' | 'notes', value: string) {
    const duringSave = saving.current;
    setDraft((previous) => {
      const edits = new Map(previous.food);
      const edit = { ...edits.get(line.item.id), item: line.item };
      const saved = field === 'quantity' ? String(line.savedQuantity) : line.savedNotes;
      if (value === saved && !duringSave) delete edit[field];
      else edit[field] = value;
      if (edit.quantity === undefined && edit.notes === undefined) edits.delete(line.item.id);
      else edits.set(line.item.id, edit);
      return { ...previous, food: edits };
    });
    if (!feedback?.reload) setFeedback(null);
  }

  const seats = (
    <p id="rsvp-seats" className="rsvp-muted">
      {summary.goingCount === null ? 'ยอดผู้เข้าร่วมเกินช่วงที่แสดงได้' :
        summary.goingCount + ' คน จาก ' + summary.goingAccountCount + ' บัญชี'}
      {summary.maxParticipants !== null && <> · รับสูงสุด {summary.maxParticipants} คน</>}
      {summary.maxParticipants === null && <> · ไม่จำกัดคนทั้งนัดหมาย</>}
    </p>
  );

  return (
    <div className="rsvp-stack"
      onFocusCapture={(event) => { focusedControl.current = event.target; }}
      onBlurCapture={(event) => {
        const target = event.target;
        queueMicrotask(() => {
          if (focusedControl.current === target && target.isConnected && document.activeElement !== target) {
            focusedControl.current = null;
          }
        });
      }}>
      {header}
      <EventViewNavigation eventPath={eventPath} homePath={homePath} view="response">
        <p className="sr-only" role="status" aria-label="สถานะการตอบรับ">
          {!open && !terminal && 'ปิดรับคำตอบแล้ว ดูคำตอบที่บันทึกไว้ได้'}
        </p>
        {!showEditor && (awaitingSavedSnapshot
          ? <div className="rsvp-stack" role="group" aria-label="โหลดคำตอบที่บันทึกล่าสุด">
            {feedbackMessage}
            <div className="draft-actions">{refreshAction}</div>
          </div>
          : feedbackMessage)}
        {!awaitingSavedSnapshot && (!showEditor || !open) && <section className="rsvp-stack rsvp-saved" aria-labelledby="rsvp-saved">
          <h2 id="rsvp-saved" ref={historyTitle} tabIndex={-1}>สรุปคำตอบของคุณ</h2>
          {!open && <p className="access-notice" tabIndex={-1} ref={readOnly}>
            {terminal ? 'ดูประวัติคำตอบที่บันทึกไว้ได้' : 'ดูคำตอบที่บันทึกไว้ได้'}
          </p>}
          {response ? <>
            <dl className="rsvp-saved-facts">
              <div><dt>การเข้าร่วม</dt><dd className="rsvp-saved-attendance" data-attendance={response.rsvpStatus}>{rsvpLabels[response.rsvpStatus]}</dd></div>
              {response.rsvpStatus === 'GOING' && <>
                <div><dt>ผู้ติดตาม (ไม่รวมคุณ)</dt><dd>{response.guestCount - 1} คน</dd></div>
                <div><dt>รวมผู้เข้าร่วม</dt><dd>{response.guestCount} คน</dd></div>
              </>}
            </dl>
            {response.rsvpStatus === 'GOING' && view.food && <SavedFood food={view.food} />}
            <dl className="rsvp-saved-facts rsvp-muted">
              <div><dt>ส่งครั้งแรก</dt><dd><time dateTime={response.createdAt}>{formatEventTime(response.createdAt)}</time></dd></div>
              <div><dt>แก้ไขล่าสุด</dt><dd><time dateTime={response.updatedAt}>{formatEventTime(response.updatedAt)}</time></dd></div>
            </dl>
            {open && !feedback?.reload && <button className="rsvp-secondary" type="button" ref={editAction} disabled={busy || savePending}
              onClick={() => {
                editFocus.current = 'editor';
                setFeedback(null);
                setDraft((previous) => ({ ...previous, editing: true }));
              }}>แก้ไขคำตอบ</button>}
          </> : <p>ยังไม่ได้ตอบรับ</p>}
          {!showEditor && feedback?.reload && <div className="draft-actions">{refreshAction}</div>}
        </section>}

        {showEditor && <form className="rsvp-stack rsvp-form" aria-labelledby="rsvp-title" noValidate onSubmit={submit}>
          <h2 id="rsvp-title" ref={editorTitle} tabIndex={-1}>
            {open ? 'ตอบรับนัดหมาย' : 'ร่างคำตอบที่ยังไม่ได้บันทึก'}
          </h2>
          {!open && <p className="access-notice">
            {terminal ? 'นัดหมายนี้ดูได้อย่างเดียว ร่างนี้ยังไม่ได้บันทึก' : 'ปิดรับคำตอบแล้ว ดูร่างที่ยังไม่ได้บันทึกได้'}
          </p>}
          <fieldset className="rsvp-options" disabled={inputsDisabled}
            aria-describedby={maxHeadcount === 0 ? 'rsvp-no-seats' : feedback?.field === 'rsvpStatus' ? 'rsvp-message-text' : undefined}>
            <legend>คุณจะเข้าร่วมหรือไม่</legend>
            {Object.entries(editableRsvpLabels).map(([status, label]) => (
              <label key={status}>
                <input type="radio" name="rsvp" value={status} ref={status === 'GOING' ? firstOption : undefined}
                  disabled={status === 'GOING' && maxHeadcount === 0}
                  checked={draft.status === status} onChange={() => change('status', status as RsvpStatus)} />
                <span>{label}</span>
              </label>
            ))}
            {maxHeadcount === 0 && <p className="rsvp-muted" id="rsvp-no-seats">ไม่มีที่นั่งเหลือสำหรับคำตอบของคุณ</p>}
          </fieldset>
          {seats}
          {(going || (!open && draftEdits.additionalGuests !== undefined)) && (
            <div className="rsvp-stack">
              {view.allowAdditionalGuests || (!open && draftEdits.additionalGuests !== undefined) ? (
                <RsvpQuantity id="rsvp-count" label="จำนวนผู้ติดตาม" stepLabel="จำนวนผู้ติดตาม" inputRef={countField}
                  value={draft.additionalGuests} max={maxAdditionalGuests}
                  disabled={inputsDisabled || maxHeadcount === 0}
                  invalid={Boolean(guestError || feedback?.field === 'guestCount')}
                  describedBy={'rsvp-seats rsvp-guest-error' + (showGuestLimit ? ' rsvp-limit' : '')
                    + (feedback?.field === 'guestCount' ? ' rsvp-message-text' : '')}
                  onChange={(value) => change('additionalGuests', value)} />
              ) : (
                <>
                  <p className="rsvp-muted">นัดหมายนี้รับเฉพาะตัวคุณ</p>
                  {open && additionalGuests !== 0 && maxHeadcount > 0 && <div className="draft-actions">
                    <button className="rsvp-secondary" type="button" disabled={inputsDisabled}
                      onClick={() => {
                        change('additionalGuests', '0');
                        firstOption.current?.focus();
                      }}>เปลี่ยนเป็นไปคนเดียว</button>
                  </div>}
                </>
              )}
              {view.allowAdditionalGuests && showGuestLimit && (
                <p className="rsvp-muted" id="rsvp-limit">พาผู้ติดตามได้สูงสุด {maxAdditionalGuests} คน</p>
              )}
              {headcount !== null && <p className="rsvp-people-total" role="status">รวม {headcount} คน</p>}
              <p id="rsvp-guest-error" className="rsvp-error rsvp-live" aria-live="polite">
                {maxHeadcount > 0 ? guestError : ''}
              </p>
            </div>
          )}
          {view.food && ((going && maxHeadcount > 0) || (!open && (going || foodEdits.size > 0))) &&
            <FoodFields lines={lines} disabled={inputsDisabled} readOnlyDraft={!open}
              invalidId={feedback?.foodItemId} onChange={changeFood} />}
          {open && !draft.status && view.food && <EmptyOrderSummary />}
          {foodEditsHidden && <p className="rsvp-muted">รายการอาหารที่แก้ไขยังไม่ได้บันทึก คุณบันทึกได้เมื่อเปิดให้สั่งอาหารอีกครั้ง</p>}
          {draft.status && draft.status !== 'GOING' &&
            <p className="rsvp-muted">คำตอบนี้จะไม่ถูกนับในยอดคน อาหาร และการชำระเงิน</p>}
          {open && draft.status !== 'GOING' && (draftEdits.additionalGuests !== undefined || foodEdits.size > 0) &&
            <p className="rsvp-muted">ยังมีการแก้ไขจำนวนคนหรือรายการอาหาร เลือกเข้าร่วมเพื่อตรวจสอบ</p>}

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
          {open && !confirm && <p className="rsvp-muted rsvp-live" id="rsvp-save-hint" aria-live="polite">{saveHint}</p>}
          <div className="draft-actions">
            {open && !confirm && <button type="submit" aria-describedby={savePending ? 'rsvp-message-text' : 'rsvp-save-hint'}
              disabled={inputsDisabled || savePending || Boolean(feedback?.reload || !draft.status || guestError || invalidFood)}>บันทึกคำตอบ</button>}
            {open && response && !confirm && <button className="rsvp-secondary" type="button" disabled={busy || savePending}
              onClick={() => {
                editFocus.current = 'summary';
                setFeedback(null);
                setDraft({ editing: false, fields: {}, food: new Map() });
              }}>ยกเลิกการแก้ไข</button>}
            {(!open || feedback?.reload || foodEditsHidden) && refreshAction}
          </div>
        </form>}
        {!showEditor && seats}
      </EventViewNavigation>
      {!awaitingSavedSnapshot && (payment || showPaymentReset ? <section className="rsvp-surface rsvp-stack" aria-labelledby="rsvp-payment">
        <h2 id="rsvp-payment">สถานะการชำระเงินของคุณ</h2>
        {payment && <>
          <p><strong>{payment.isPaid ? 'จ่ายแล้ว' : 'ยังไม่จ่าย'}</strong></p>
          <p className="rsvp-muted">สถานะนี้มาจากการแจ้งของคุณเอง ระบบไม่ได้รับหรือยืนยันการโอนเงิน</p>
        </>}
        {showPaymentReset && <p className="access-notice" role="status">
          สถานะการชำระเงินเปลี่ยนเป็นยังไม่จ่าย เนื่องจากข้อมูลที่ใช้คำนวณยอดชำระเปลี่ยนไป
        </p>}
        {paymentFeedbackMessage}
        <div className="draft-actions">
          {payment && canReportPayment(eventStatus) && canReportPayment(view.effectiveStatus) && paymentFeedback?.availability !== 'read-only' &&
            <button className="rsvp-secondary" type="button" disabled={busy || savePending || Boolean(confirm) || paymentFeedback?.reload}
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
      ))}
    </div>
  );
}
