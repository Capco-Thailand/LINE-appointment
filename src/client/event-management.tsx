import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { lifecycleStatusLabels } from '../shared/event-display.ts';
import { Link, useLocation } from 'react-router';
import type { EventStatus } from '../shared/my-events.ts';
import { isHomePath } from '../shared/return-to.ts';
import { bangkokDateTime, formatEventTime, readEventSnapshot, utcDateTime, type EventSnapshot } from './event-time.ts';

const detailFields = ['description', 'eventDateTime', 'locationName', 'locationUrl', 'restaurantContact', 'responseDeadline'] as const;

export type ManagedEvent = {
  id: string;
  title: string;
  revision: number;
  effectiveStatus: EventStatus;
  viewerRole: 'organizer';
} & Record<(typeof detailFields)[number], string | null>;

export function isManagedEvent(value: unknown): value is ManagedEvent {
  if (!value || typeof value !== 'object') return false;
  const event = value as Partial<ManagedEvent>;
  return event.viewerRole === 'organizer' && typeof event.id === 'string'
    && typeof event.title === 'string' && typeof event.revision === 'number' && Number.isSafeInteger(event.revision)
    && typeof event.effectiveStatus === 'string' && Object.hasOwn(lifecycleStatusLabels, event.effectiveStatus)
    && detailFields.every((key) => event[key] === null || typeof event[key] === 'string');
}

function formValues(event: ManagedEvent) {
  const local = event.eventDateTime ? bangkokDateTime(event.eventDateTime) : '';
  return {
    title: event.title,
    description: event.description ?? '',
    date: local.slice(0, 10),
    time: local.slice(11, 16),
    locationName: event.locationName ?? '',
    locationUrl: event.locationUrl ?? '',
    restaurantContact: event.restaurantContact ?? '',
    responseDeadline: event.responseDeadline ? bangkokDateTime(event.responseDeadline).slice(0, 16) : '',
  };
}

type Field = keyof ReturnType<typeof formValues>;

function normalizedField(key: Field, value: string) {
  return key === 'title' || key === 'locationUrl' ? value.trim() : value;
}

type Issues = Record<string, string>;
type Issue = { message: string; fields?: Issues; reload?: boolean; sessionChanged?: boolean };
type Action = 'close' | 'reopen' | 'complete' | 'cancel' | 'edit' | 'reload';

const feedback: Record<Action, string> = {
  close: 'ปิดรับคำตอบแล้ว',
  reopen: 'เปิดรับคำตอบอีกครั้งแล้ว',
  complete: 'บันทึกการเสร็จสิ้นแล้ว',
  cancel: 'ยกเลิกนัดหมายแล้ว',
  edit: 'บันทึกข้อมูลนัดหมายแล้ว',
  reload: 'โหลดข้อมูลล่าสุดแล้ว กรุณาตรวจสอบก่อนดำเนินการอีกครั้ง',
};

type Props = {
  event: ManagedEvent;
  eventPath: string;
  csrfToken: string;
  refreshSession: () => void;
  acceptEvent: (event: ManagedEvent, snapshot: EventSnapshot) => boolean;
};

export function EventManagement({ event, eventPath, csrfToken, refreshSession, acceptEvent }: Props) {
  const { state } = useLocation();
  const [changes, setChanges] = useState<Partial<Record<Field, string>>>({});
  const [conflicts, setConflicts] = useState<Field[]>([]);
  const [reopenDeadline, setReopenDeadline] = useState('');
  const [clearDeadline, setClearDeadline] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [completionReview, setCompletionReview] = useState<{ unpaidAccountCount: number; revision: number } | null>(null);
  const [issue, setIssue] = useState<Issue | null>(null);
  const [notice, setNotice] = useState<{ message: string } | null>(null);
  const [pending, setPending] = useState<Action | null>(null);
  const panel = useRef<HTMLElement>(null);
  const status = useRef<HTMLParagraphElement>(null);
  const alert = useRef<HTMLParagraphElement>(null);
  const inFlight = useRef<AbortController | null>(null);
  const finishAction = useRef<HTMLButtonElement>(null);
  const completionWarning = useRef<HTMLParagraphElement>(null);
  const effective = event.effectiveStatus;
  const closed = effective === 'CLOSED';
  const terminal = effective === 'COMPLETED' || effective === 'CANCELLED';
  const review = completionReview?.revision === event.revision ? completionReview : null;
  const disabled = pending !== null || issue?.reload === true || issue?.sessionChanged === true;
  const currentValues = formValues(event);
  const values = { ...currentValues, ...(closed ? changes : {}) };

  useEffect(() => () => inFlight.current?.abort(), []);

  useEffect(() => {
    if (issue) {
      (panel.current?.querySelector<HTMLElement>('[aria-invalid="true"]:not(:disabled)') ?? alert.current)?.focus();
    } else if (notice) {
      status.current?.focus();
    }
  }, [issue, notice]);

  useEffect(() => {
    if (review) completionWarning.current?.focus();
  }, [review]);

  function showIssue(next: Issue) {
    setNotice(null);
    setIssue(next);
  }

  async function submit(action: Action, input: Record<string, unknown> = {}) {
    if (inFlight.current) return;
    const controller = new AbortController();
    const { signal } = controller;
    inFlight.current = controller;
    setPending(action);
    setCompletionReview(null);
    setNotice(null);
    setIssue(null);
    try {
      const reload = action === 'reload';
      const editing = action === 'edit';
      const path = '/api' + eventPath + (reload || editing ? '' : '/' + action);
      const response = await fetch(path, {
        method: reload ? 'GET' : editing ? 'PATCH' : 'POST',
        headers: reload ? undefined : { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
        body: reload ? undefined : JSON.stringify({ ...input, expectedRevision: event.revision }),
        cache: 'no-store',
        redirect: 'error',
        referrerPolicy: 'origin',
        signal,
      });
      if (signal.aborted) return;
      if (response.status === 401) return refreshSession();
      const snapshot = readEventSnapshot(response);
      const { data, error } = await response.json();
      if (signal.aborted) return;
      if (response.ok && isManagedEvent(data) && data.id === event.id) {
        if (!acceptEvent(data, snapshot)) return;
        if (!reload || data.effectiveStatus !== 'CLOSED') {
          setChanges({});
          setConflicts([]);
          setReopenDeadline('');
          setClearDeadline(false);
        } else {
          const fresh = formValues(data);
          const retained = (Object.keys(changes) as Field[]).filter((key) =>
            normalizedField(key, values[key]) !== normalizedField(key, currentValues[key]));
          setChanges(Object.fromEntries(retained.map((key) => [key, values[key]])));
          setConflicts((previous) => retained.filter((key) => previous.includes(key)
            || normalizedField(key, currentValues[key]) !== normalizedField(key, fresh[key])));
        }
        setConfirmCancel(false);
        setNotice({ message: feedback[action] });
        return;
      }
      if (action === 'complete' && response.status === 409 && error?.code === 'COMPLETION_CONFIRMATION_REQUIRED'
        && Number.isSafeInteger(error.unpaidAccountCount) && error.unpaidAccountCount > 0) {
        setCompletionReview({ unpaidAccountCount: error.unpaidAccountCount, revision: event.revision });
      } else if (response.status === 409) {
        showIssue({ message: 'ข้อมูลนัดหมายเปลี่ยนแล้ว กรุณาโหลดข้อมูลล่าสุดเพื่อตรวจสอบ', reload: true });
      } else if (response.status === 422 && error?.fields && typeof error.fields === 'object') {
        showIssue({ message: 'กรุณาตรวจสอบข้อมูลที่กรอก', fields: error.fields });
      } else if (response.status === 403 && error?.code === 'INVALID_CSRF') {
        showIssue({ message: 'เซสชันการเข้าสู่ระบบเปลี่ยนไป กรุณารีเฟรชการเข้าสู่ระบบ', sessionChanged: true });
      } else if (response.status === 404 || response.status === 403 || response.ok) {
        showIssue({ message: 'เปิดข้อมูลจัดการนัดหมายไม่ได้ กรุณากลับไปหน้านัดหมาย', reload: true });
      } else {
        throw new Error('Unable to update event');
      }
    } catch {
      if (!signal.aborted) showIssue({
        message: action === 'reload' ? 'โหลดข้อมูลล่าสุดไม่สำเร็จ กรุณาลองอีกครั้ง' : 'บันทึกไม่สำเร็จ กรุณาตรวจสอบข้อมูลล่าสุด',
        reload: true,
      });
    } finally {
      if (!signal.aborted) {
        inFlight.current = null;
        setPending(null);
      }
    }
  }

  function saveEdit(form: FormEvent<HTMLFormElement>) {
    form.preventDefault();
    const input: Record<string, string | null> = {};
    for (const key of ['title', 'description', 'locationName', 'locationUrl', 'restaurantContact'] as const) {
      const value = normalizedField(key, values[key]);
      if (value !== normalizedField(key, currentValues[key])) input[key] = value || null;
    }
    const fields: Issues = {};
    if (!normalizedField('title', values.title)) fields.title = 'กรุณากรอกชื่อนัด';
    if (values.date !== currentValues.date || values.time !== currentValues.time) {
      const timestamp = utcDateTime(values.date + 'T' + values.time);
      if (timestamp) input.eventDateTime = timestamp;
      else fields.eventDateTime = 'กรุณาระบุวันที่และเวลานัดให้ถูกต้อง';
    }
    const control = form.currentTarget.elements.namedItem('responseDeadline') as HTMLInputElement;
    if (control.validity.badInput) fields.responseDeadline = 'กรุณาระบุวันและเวลาปิดรับคำตอบให้ถูกต้อง';
    if (values.responseDeadline !== currentValues.responseDeadline) {
      input.responseDeadline = utcDateTime(values.responseDeadline);
      if (values.responseDeadline && !input.responseDeadline) fields.responseDeadline = 'กรุณาระบุวันและเวลาปิดรับคำตอบให้ถูกต้อง';
    }
    if (Object.keys(fields).length) showIssue({ message: 'กรุณาตรวจสอบข้อมูลที่กรอก', fields });
    else if (Object.keys(input).length) void submit('edit', input);
    else {
      setIssue(null);
      setNotice({ message: 'ไม่มีข้อมูลที่เปลี่ยนแปลง' });
    }
  }

  function reopen(form: FormEvent<HTMLFormElement>) {
    form.preventDefault();
    const deadline = clearDeadline ? null : utcDateTime(reopenDeadline);
    if (!clearDeadline && deadline === null) {
      showIssue({ message: 'กรุณาตรวจสอบกำหนดปิดรับคำตอบ', fields: {
        deadline: 'กรุณาระบุกำหนดปิดรับในอนาคต หรือล้างกำหนดเดิม',
      } });
    } else {
      void submit('reopen', { deadline });
    }
  }

  function editField(key: Field, label: string, type = 'text') {
    const id = 'manage-' + key;
    const error = issue?.fields?.[key === 'date' || key === 'time' ? 'eventDateTime' : key];
    const conflict = conflicts.includes(key) && normalizedField(key, values[key]) !== normalizedField(key, currentValues[key]);
    const describedBy = [error && id + '-error', conflict && id + '-latest'].filter(Boolean).join(' ');
    const props = {
      id,
      name: key,
      value: values[key],
      'aria-invalid': !!error || undefined,
      'aria-describedby': describedBy || undefined,
      onChange: ({ target }: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
        const value = target.value;
        setChanges((previous) => {
          const next = { ...previous };
          if (value === currentValues[key]) delete next[key];
          else next[key] = value;
          return next;
        });
      },
    };
    return (
      <div className="draft-field">
        <label htmlFor={id}>{label}</label>
        {type === 'textarea' ? <textarea {...props} rows={3} /> : <input {...props} type={type} />}
        {error && <p className="draft-field-error" id={id + '-error'}>{error}</p>}
        {conflict && <p className="access-notice" id={id + '-latest'}>
          {currentValues[key] ? 'ค่าล่าสุดที่บันทึกไว้คือ ' + currentValues[key] : 'ยังไม่มีค่าที่บันทึกไว้'}
        </p>}
      </div>
    );
  }

  const deadlineError = issue?.fields?.deadline;
  return (
    <section ref={panel} className="access-panel draft-panel lifecycle-panel" aria-labelledby="event-management-heading">
      <header className="lifecycle-facts">
        <h1 id="event-management-heading">สถานะของนัดหมาย</h1>
        <p className="lifecycle-title">{event.title}</p>
        {event.eventDateTime && <p>{formatEventTime(event.eventDateTime)} · เวลาในกรุงเทพฯ</p>}
        {event.locationName && <p>{event.locationName}</p>}
        {event.responseDeadline && <p>กำหนดปิดรับคำตอบ {formatEventTime(event.responseDeadline)}</p>}
      </header>
      <div className="lifecycle-feedback">
        <p className="home-status" data-status={effective} role="status" aria-label="สถานะปัจจุบัน" tabIndex={-1} ref={status}>
          {lifecycleStatusLabels[effective]}
        </p>
        {pending && <p role="status">{pending === 'reload' ? 'กำลังโหลดข้อมูลล่าสุด' : 'กำลังบันทึก'}</p>}
        {notice && !pending && notice.message !== lifecycleStatusLabels[effective] && <p role="status">{notice.message}</p>}
      </div>
      {issue && (
        <div className="draft-form-feedback">
          <p className="access-notice" role="alert" tabIndex={-1} ref={alert}>{issue.message}</p>
          {issue.reload && <button type="button" className="draft-secondary" disabled={pending !== null} onClick={() => void submit('reload')}>โหลดข้อมูลล่าสุด</button>}
          {issue.sessionChanged && <button type="button" className="draft-secondary" onClick={refreshSession}>รีเฟรชการเข้าสู่ระบบ</button>}
        </div>
      )}
      {effective === 'PUBLISHED' && (
        <div className="draft-actions">
          <button type="button" onClick={() => void submit('close')} disabled={disabled}>ปิดรับคำตอบ</button>
        </div>
      )}
      {closed && (
        <>
          <form className="draft-form" onSubmit={reopen} noValidate>
            <fieldset className="draft-group" disabled={disabled}>
              <legend>เปิดรับคำตอบอีกครั้ง</legend>
              <div className="draft-field">
                <label htmlFor="reopen-deadline">กำหนดใหม่ (เวลาในกรุงเทพฯ)</label>
                <input id="reopen-deadline" type="datetime-local" value={reopenDeadline} disabled={clearDeadline}
                  aria-invalid={!!deadlineError || undefined} aria-describedby={deadlineError ? 'reopen-deadline-error' : undefined}
                  onChange={({ target }) => setReopenDeadline(target.value)} />
                {deadlineError && <p id="reopen-deadline-error" className="draft-field-error">{deadlineError}</p>}
              </div>
              <label className="draft-check">
                <input type="checkbox" checked={clearDeadline} onChange={({ target }) => setClearDeadline(target.checked)} />
                ล้างกำหนดเดิม
              </label>
              <div className="draft-actions"><button type="submit">เปิดรับคำตอบอีกครั้ง</button></div>
            </fieldset>
          </form>
          <div className="draft-actions">
            <button className="draft-secondary" type="button" ref={finishAction}
              onClick={() => void submit('complete')} disabled={disabled} aria-expanded={review !== null}>
              ทำเครื่องหมายว่าเสร็จสิ้น
            </button>
          </div>
          {review && (
            <div className="draft-form-feedback" role="group" aria-label="ตรวจสอบก่อนให้นัดหมายเสร็จสิ้น">
              <p className="access-notice" role="alert" tabIndex={-1} ref={completionWarning}>
                ยังมี {review.unpaidAccountCount} บัญชีที่ยืนยันเข้าร่วมและยังไม่แจ้งว่าจ่าย คุณสามารถยืนยันให้นัดหมายเสร็จสิ้นได้
              </p>
              <div className="draft-actions">
                <button type="button" onClick={() => void submit('complete', { confirmUnpaid: review.unpaidAccountCount })}
                  disabled={disabled}>ยืนยันให้นัดหมายเสร็จสิ้น</button>
                <button type="button" className="draft-secondary" disabled={disabled} onClick={() => {
                  setCompletionReview(null);
                  finishAction.current?.focus();
                }}>กลับไปตรวจสอบ</button>
              </div>
            </div>
          )}
        </>
      )}
      {!terminal && (
        <details className="lifecycle-confirm" open={confirmCancel} onToggle={({ currentTarget }) => setConfirmCancel(currentTarget.open)}>
          <summary>ยกเลิกนัดหมาย</summary>
          <p className="access-notice">หลังยกเลิก ผู้ที่มีสิทธิ์จะยังเปิดดูประวัติได้ การตอบรับและการแก้ไขจะถูกปิด</p>
          <button className="menu-danger" type="button" onClick={() => void submit('cancel')} disabled={disabled}>ยืนยันยกเลิกนัดหมาย</button>
        </details>
      )}
      {terminal && <p className="access-notice">ประวัตินัดหมายแบบอ่านอย่างเดียว</p>}
      {closed && (
        <form className="draft-form" onSubmit={saveEdit} noValidate>
          <fieldset className="draft-group" disabled={disabled}>
            <legend>แก้ไขข้อมูลนัดหมาย</legend>
            <p>ช่วงปิดรับคำตอบ แก้ไขข้อมูลทั่วไปได้ เมนู ราคา และการตั้งค่าการตอบรับถูกล็อก</p>
            {editField('title', 'ชื่อนัด')}
            {editField('description', 'รายละเอียด', 'textarea')}
            <div className="draft-field-pair">
              {editField('date', 'วันที่นัด', 'date')}
              {editField('time', 'เวลาในกรุงเทพฯ', 'time')}
            </div>
            <div className="draft-field-pair">
              {editField('locationName', 'สถานที่')}
              {editField('locationUrl', 'ลิงก์สถานที่', 'url')}
            </div>
            {editField('restaurantContact', 'ข้อมูลติดต่อร้าน')}
            {editField('responseDeadline', 'ปิดรับคำตอบ (ถ้ามี) · เวลาในกรุงเทพฯ', 'datetime-local')}
            <p>การแก้กำหนดปิดรับจะคงสถานะปิดรับคำตอบไว้</p>
            <div className="draft-actions"><button type="submit">บันทึกข้อมูลนัดหมาย</button></div>
          </fieldset>
        </form>
      )}
      <div className="draft-actions">
        <Link className="home-action" to={eventPath} state={{ homePath: isHomePath(state?.homePath) ? state.homePath : '/' }}>
          กลับไปหน้านัดหมาย
        </Link>
      </div>
    </section>
  );
}
