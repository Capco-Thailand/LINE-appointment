import { type ChangeEvent, type FormEvent, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { isEventDraft, type EventDraft, type EventDraftFields } from '../shared/event-drafts.ts';
import { isHomePath } from '../shared/return-to.ts';

const bangkokFormatter = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Bangkok',
  calendar: 'iso8601',
  numberingSystem: 'latn',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

function bangkokDateTime(value: string | number) {
  const parts = Object.fromEntries(bangkokFormatter.formatToParts(new Date(value))
    .map(({ type, value }) => [type, value]));
  return `${parts.year?.padStart(4, '0')}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}`;
}

function utcDateTime(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const wallTime = value + ':00';
  const wallStamp = Date.parse(wallTime + 'Z');
  if (!Number.isFinite(wallStamp)) return null;

  // Read Bangkok's offset on the selected date, including historical offset changes.
  const guess = wallStamp - 7 * 60 * 60 * 1000;
  const offset = Date.parse(bangkokDateTime(guess) + 'Z') - guess;
  const stamp = wallStamp - offset;
  return Number.isFinite(stamp) && bangkokDateTime(stamp) === wallTime ? new Date(stamp).toISOString() : null;
}

function formValues(draft?: EventDraft) {
  const local = draft?.eventDateTime ? bangkokDateTime(draft.eventDateTime) : '';
  return {
    title: draft?.title ?? '',
    description: draft?.description ?? '',
    date: local.slice(0, 10),
    time: local.slice(11, 16),
    locationName: draft?.locationName ?? '',
    locationUrl: draft?.locationUrl ?? '',
    responseDeadline: draft?.responseDeadline ? bangkokDateTime(draft.responseDeadline).slice(0, 16) : '',
    maxParticipants: String(draft?.maxParticipants ?? ''),
    allowAdditionalGuests: draft?.allowAdditionalGuests ?? true,
    maxGuestsPerResponse: String(draft?.maxGuestsPerResponse ?? ''),
    enableFoodOrdering: draft?.enableFoodOrdering ?? true,
    enablePaymentTracking: draft?.enablePaymentTracking ?? true,
    paymentInstructions: draft?.paymentInstructions ?? '',
  };
}

type FormValues = ReturnType<typeof formValues>;
type FormKey = keyof FormValues;
type FlagKey = 'allowAdditionalGuests' | 'enableFoodOrdering' | 'enablePaymentTracking';
type InputKey = Exclude<FormKey, FlagKey>;
type FieldErrors = Partial<Record<FormKey, string>>;
type FormIssue = { message: string; fields?: FieldErrors; stale?: boolean; sessionChanged?: boolean };

const fieldKeys = Object.keys(formValues()) as FormKey[];
const inputError = 'กรุณาตรวจสอบข้อมูลนัดหมาย';
const saveError = 'บันทึกแบบร่างไม่สำเร็จ กรุณาลองอีกครั้ง';
const unavailable = 'นัดหมายนี้แก้ไขแบบร่างไม่ได้';

function draftInput(values: FormValues): EventDraftFields {
  return {
    title: values.title.trim(),
    description: values.description || null,
    eventDateTime: utcDateTime(values.date + 'T' + values.time),
    locationName: values.locationName || null,
    locationUrl: values.locationUrl.trim() || null,
    responseDeadline: utcDateTime(values.responseDeadline),
    maxParticipants: values.maxParticipants === '' ? null : Number(values.maxParticipants),
    allowAdditionalGuests: values.allowAdditionalGuests,
    maxGuestsPerResponse: values.maxGuestsPerResponse === '' ? null : Number(values.maxGuestsPerResponse),
    enableFoodOrdering: values.enableFoodOrdering,
    enablePaymentTracking: values.enablePaymentTracking,
    paymentInstructions: values.paymentInstructions || null,
  };
}

function changedDraftInput(input: EventDraftFields, previous: EventDraftFields) {
  const keys = Object.keys(input) as (keyof EventDraftFields)[];
  return Object.fromEntries(keys.filter((key) =>
    (key !== 'maxGuestsPerResponse' || input.allowAdditionalGuests) && input[key] !== previous[key])
    .map((key) => [key, input[key]]));
}

function readFieldErrors(value: unknown): FieldErrors {
  if (!value || typeof value !== 'object') return {};
  const errors = value as Record<string, unknown>;
  const fields: FieldErrors = {};
  for (const key of fieldKeys) {
    const message = errors[key === 'date' || key === 'time' ? 'eventDateTime' : key];
    if (typeof message === 'string') fields[key] = message;
  }
  return fields;
}

type Props = {
  draft?: EventDraft;
  csrfToken: string;
  refreshSession: () => void;
};

export function EventDraftForm({ draft, csrfToken, refreshSession }: Props) {
  const [current, setCurrent] = useState(draft);
  const [values, setValues] = useState(() => formValues(draft));
  const [issue, setIssue] = useState<FormIssue | null>(null);
  const [status, setStatus] = useState('');
  const [pending, setPending] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const summary = useRef<HTMLParagraphElement>(null);
  const request = useRef<AbortController | null>(null);
  const createKeys = useRef(new Map<string, string>());
  const navigate = useNavigate();
  const { state } = useLocation();
  const homePath: unknown = state?.homePath;
  const returnHome = isHomePath(homePath) ? homePath : '/';
  const copiedDraftNeedsDate = state?.copiedDraft === true && draft?.eventDateTime === null;

  useEffect(() => {
    if (copiedDraftNeedsDate) form.current?.querySelector<HTMLInputElement>('[name="date"]')?.focus();
  }, [copiedDraftNeedsDate]);

  useEffect(() => {
    if (issue) (form.current?.querySelector<HTMLElement>('[aria-invalid="true"]') ?? summary.current)?.focus();
  }, [issue]);

  useEffect(() => () => request.current?.abort(), []);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (request.current || issue?.sessionChanged) return;
    const input = draftInput(values);
    const fields: FieldErrors = {};
    if (!input.title) fields.title = 'กรุณากรอกชื่อนัด';
    if (!values.date) fields.date = 'กรุณาระบุวันที่นัด';
    if (!values.time) fields.time = 'กรุณาระบุเวลานัด';
    if (values.date && values.time && !input.eventDateTime) fields.date = 'กรุณาระบุวันที่และเวลานัดให้ถูกต้อง';
    if (values.responseDeadline && !input.responseDeadline) fields.responseDeadline = 'กรุณาระบุวันและเวลาปิดรับคำตอบให้ถูกต้อง';
    for (const key of ['maxParticipants', 'maxGuestsPerResponse'] as const) {
      const control = event.currentTarget.elements.namedItem(key);
      if (control instanceof HTMLInputElement && !control.disabled && (control.validity.badInput || Number.isNaN(input[key]))) {
        fields[key] = 'กรุณากรอกจำนวนเต็มมากกว่า 0';
      }
    }
    if (Object.keys(fields).length > 0) {
      setIssue({ message: inputError, fields });
      setStatus('');
      return;
    }

    const headers: Record<string, string> = { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken };
    let body: string;
    if (current) {
      const changes = changedDraftInput(input, draftInput(formValues(current)));
      body = JSON.stringify({ ...changes, expectedRevision: current.revision });
    } else {
      if (!values.allowAdditionalGuests) input.maxGuestsPerResponse = null;
      body = JSON.stringify(input);
      const key = createKeys.current.get(body) ?? crypto.randomUUID();
      createKeys.current.set(body, key);
      headers['Idempotency-Key'] = key;
    }

    const controller = new AbortController();
    const { signal } = controller;
    request.current = controller;
    setPending(true);
    setIssue(null);
    setStatus('');
    try {
      const response = await fetch(current ? '/api' + current.canonicalPath : '/api/events', {
        method: current ? 'PATCH' : 'POST',
        headers,
        cache: 'no-store',
        redirect: 'error',
        referrerPolicy: 'origin',
        body,
        signal,
      });
      if (signal.aborted) return;
      if (response.status === 401) return refreshSession();
      const { data, error } = await response.json();
      if (signal.aborted) return;
      if (response.ok) {
        if (!isEventDraft(data)) throw new Error('Invalid event draft');
        void navigate(data.canonicalPath, { replace: true, state: { homePath: returnHome, draftSaved: true } });
      } else if (response.status === 422) {
        setIssue({ message: inputError, fields: readFieldErrors(error?.fields) });
      } else if (response.status === 409 && error?.code === 'STALE_REVISION') {
        setIssue({ message: 'แบบร่างถูกแก้ไขแล้ว กรุณาตรวจสอบข้อมูลล่าสุด', stale: true });
      } else if (response.status === 403 && error?.code === 'INVALID_CSRF') {
        setIssue({
          message: 'เซสชันการเข้าสู่ระบบเปลี่ยนไป ข้อมูลที่ยังไม่บันทึกจะหายเมื่อรีเฟรชการเข้าสู่ระบบ',
          sessionChanged: true,
        });
      } else {
        const inaccessible = [404, 409].includes(response.status) || error?.code === 'FORBIDDEN';
        setIssue({ message: error?.code === 'IDEMPOTENCY_CONFLICT' ? 'คำขอบันทึกนี้ถูกใช้กับข้อมูลอื่นแล้ว'
          : inaccessible ? unavailable : saveError });
      }
    } catch {
      if (!signal.aborted) setIssue({ message: saveError });
    } finally {
      if (!signal.aborted) {
        request.current = null;
        setPending(false);
      }
    }
  }

  async function reloadDraft() {
    if (!current || request.current) return;
    const controller = new AbortController();
    const { signal } = controller;
    request.current = controller;
    setPending(true);
    try {
      const response = await fetch('/api' + current.canonicalPath, { cache: 'no-store', redirect: 'error', signal });
      if (signal.aborted) return;
      if (response.status === 401) return refreshSession();
      if (response.status === 404) {
        setIssue({ message: unavailable });
        return;
      }
      if (!response.ok) throw new Error('Unable to load draft');
      const { data } = await response.json();
      if (signal.aborted) return;
      if (!isEventDraft(data)) {
        setIssue({ message: unavailable });
        return;
      }

      const previous = draftInput(formValues(current));
      const fresh = formValues(data);
      setValues((local) => {
        const changes = changedDraftInput(draftInput(local), previous);
        const retained = fieldKeys.filter((key) => Object.hasOwn(changes, key === 'date' || key === 'time' ? 'eventDateTime' : key));
        return { ...fresh, ...Object.fromEntries(retained.map((key) => [key, local[key]])) };
      });
      setCurrent(data);
      setIssue(null);
      setStatus('โหลดแบบร่างล่าสุดแล้ว เก็บค่าที่คุณแก้ไว้ กรุณาตรวจสอบก่อนบันทึกอีกครั้ง');
    } catch {
      if (!signal.aborted) setIssue({ message: 'โหลดข้อมูลล่าสุดไม่สำเร็จ กรุณาลองอีกครั้ง', stale: true });
    } finally {
      if (!signal.aborted) {
        request.current = null;
        setPending(false);
      }
    }
  }

  function field(key: InputKey, label: string, type = 'text', required = false, disabled = false) {
    const error = issue?.fields?.[key];
    const id = 'draft-' + key;
    const dateHelp = copiedDraftNeedsDate && (key === 'date' || key === 'time') ? 'draft-copy-date' : undefined;
    const props = {
      id, name: key, required, disabled,
      value: values[key],
      'aria-invalid': !!error || undefined,
      'aria-describedby': [error && id + '-error', dateHelp].filter(Boolean).join(' ') || undefined,
      onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
        const value = event.target.value;
        setValues((local) => ({ ...local, [key]: value }));
      },
    };
    return (
      <div className="draft-field">
        <label htmlFor={id}>{label}</label>
        {type === 'textarea' ? <textarea {...props} rows={3} /> : (
          <input {...props} type={type} min={type === 'number' ? 1 : undefined}
            inputMode={type === 'number' ? 'numeric' : undefined} />
        )}
        {error && <p className="draft-field-error" id={id + '-error'}>{error}</p>}
      </div>
    );
  }

  function flag(key: FlagKey, label: string) {
    const error = issue?.fields?.[key];
    const id = 'draft-' + key;
    return (
      <div>
        <label className="draft-check" htmlFor={id}>
          <input id={id} name={key} type="checkbox" checked={values[key]}
            aria-invalid={!!error || undefined} aria-describedby={error ? id + '-error' : undefined}
            onChange={(event) => {
              const checked = event.target.checked;
              setValues((local) => ({ ...local, [key]: checked }));
            }} />
          {label}
        </label>
        {error && <p className="draft-field-error" id={id + '-error'}>{error}</p>}
      </div>
    );
  }

  return (
    <section className="access-panel draft-panel" aria-labelledby="draft-form-title">
      <header>
        <p className="home-status">ฉบับร่าง</p>
        <h1 id="draft-form-title">{draft ? 'แก้ไขแบบร่าง' : 'สร้างนัดหมาย'}</h1>
      </header>
      {copiedDraftNeedsDate && (
        <div className="access-notice">
          <p role="status">สร้างสำเนาเป็นแบบร่างแล้ว</p>
          <p id="draft-copy-date">กรอกวันและเวลาใหม่ก่อนเผยแพร่สำเนา</p>
        </div>
      )}
      <form ref={form} className="draft-form" noValidate onSubmit={(event) => void save(event)}>
        {issue && (
          <div className="draft-form-feedback">
            <p ref={summary} className="access-notice" role="alert" tabIndex={-1}>{issue.message}</p>
            {issue.sessionChanged && (
              <button className="draft-secondary" type="button" onClick={refreshSession}>รีเฟรชการเข้าสู่ระบบ</button>
            )}
            {issue.stale && (
              <button className="draft-secondary" type="button" disabled={pending} onClick={() => void reloadDraft()}>
                {pending ? 'กำลังโหลด' : 'โหลดข้อมูลล่าสุด'}
              </button>
            )}
          </div>
        )}
        {status && <p className="access-notice" role="status">{status}</p>}
        <fieldset className="draft-group" disabled={pending}>
          <legend>ข้อมูลนัดหมาย</legend>
          {field('title', 'ชื่อนัด', 'text', true)}
          {field('description', 'รายละเอียด', 'textarea')}
          <div className="draft-field-pair">
            {field('date', 'วันที่นัด', 'date', true)}
            {field('time', 'เวลาในกรุงเทพฯ', 'time', true)}
          </div>
          <div className="draft-field-pair">
            {field('locationName', 'สถานที่')}
            {field('locationUrl', 'ลิงก์สถานที่', 'url')}
          </div>
        </fieldset>

        <fieldset className="draft-group" disabled={pending}>
          <legend>การตอบรับ</legend>
          <div className="draft-field-pair">
            {field('responseDeadline', 'ปิดรับคำตอบ (ถ้ามี) · เวลาในกรุงเทพฯ', 'datetime-local')}
            {field('maxParticipants', 'จำนวนคนสูงสุด (ถ้ามี)', 'number')}
          </div>
          {flag('allowAdditionalGuests', 'อนุญาตผู้ติดตาม')}
          {field('maxGuestsPerResponse', 'จำนวนผู้ติดตามสูงสุด (ถ้ามี)', 'number', false, !values.allowAdditionalGuests)}
          {flag('enableFoodOrdering', 'เปิดรายการสั่งอาหาร')}
        </fieldset>

        <fieldset className="draft-group" disabled={pending}>
          <legend>การชำระเงิน</legend>
          {flag('enablePaymentTracking', 'เปิดการแจ้งสถานะชำระเงิน')}
          {values.enablePaymentTracking && field('paymentInstructions', 'วิธีชำระเงิน (ถ้ามี)', 'textarea')}
        </fieldset>

        <div className="draft-actions">
          <button type="submit" disabled={pending || issue?.sessionChanged}>{pending && !issue ? 'กำลังบันทึก' : 'บันทึกแบบร่าง'}</button>
          <Link className="home-action" to={returnHome}>กลับไปหน้านัดหมายของฉัน</Link>
        </div>
      </form>
    </section>
  );
}
