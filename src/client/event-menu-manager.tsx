import { useEffect, useId, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link, useLocation } from 'react-router';
import {
  formatMenuPrice, parseMenuPrice, type MenuItem, type MenuSave, type OrganizerMenu, type PricePreview, type RestaurantSave,
} from '../shared/event-menu.ts';

type Target = { kind: 'restaurant' } | { kind: 'add' } | { kind: 'item'; id: string };
type Changes = Record<string, string | number | boolean | null>;
type FieldEdit = { value: string; baseline: string | number | null };
type PriceReview = { target: Target; changes: Changes; impact: PricePreview };
type Feedback = {
  target: Target;
  message: string;
  kind: 'error' | 'saved' | 'stale' | 'review' | 'session';
  fields?: Record<string, string>;
};

type Fields = {
  key: string;
  label: string;
  value: string | null;
  type?: 'textarea' | 'url' | 'decimal' | 'numeric';
  help?: string;
}[];

const saveFailed = 'บันทึกไม่สำเร็จ กรุณาลองอีกครั้ง';
const closed = 'นัดหมายนี้ปิดการแก้ไขร้านอาหารและเมนูแล้ว';
const priceGuide = 'menu-price-guide';
const orderGuide = 'menu-order-guide';

export function isOrganizerMenu(value: unknown): value is OrganizerMenu {
  if (!value || typeof value !== 'object') return false;
  const menu = value as Partial<OrganizerMenu>;
  return typeof menu.title === 'string' && typeof menu.canEdit === 'boolean' && Number.isSafeInteger(menu.revision)
    && !!menu.restaurant && Array.isArray(menu.items);
}

function fieldMessages(value: unknown) {
  if (value === null || typeof value !== 'object') return {};
  return Object.fromEntries(Object.entries(value).filter(([, message]) => typeof message === 'string')) as Record<string, string>;
}

function isSameTarget(first: Target, second: Target) {
  return first.kind === 'item' && second.kind === 'item' ? first.id === second.id : first.kind === second.kind;
}

function normalizedField(kind: Target['kind'], key: string, value: string | null) {
  if (kind !== 'restaurant') {
    if (key === 'name') return value?.trim() || null;
    if (key === 'price') {
      const satang = parseMenuPrice(value);
      if (satang !== undefined) return formatMenuPrice(satang);
    }
    if (key === 'displayOrder' && value !== null && /^[0-9]+$/.test(value)) return Number(value);
  }
  return value || null;
}

async function createStorageKey(eventPath: string, changes: Changes) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(changes)));
  const fingerprint = Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('');
  return 'gathering:menu-create:' + eventPath + ':' + fingerprint;
}

type RecordFormProps = {
  target: Target;
  label?: string;
  fields: Fields;
  item?: MenuItem;
  busy: boolean;
  canSave: boolean;
  readOnly: boolean;
  feedback: Feedback | null;
  reviewing: boolean;
  priceReview: PriceReview | null;
  cancelPriceReview: () => void;
  save: (target: Target, changes: Changes, confirmationToken?: string) => Promise<boolean>;
  reload: () => void;
  refreshSession: () => void;
};

function RecordForm({
  target, label, fields, item, busy, canSave, readOnly, feedback, reviewing, priceReview, cancelPriceReview, save, reload, refreshSession,
}: RecordFormProps) {
  const [edits, setEdits] = useState<Record<string, FieldEdit>>({});
  const [confirming, setConfirming] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const message = useRef<HTMLParagraphElement>(null);
  const disableButton = useRef<HTMLButtonElement>(null);
  const confirmButton = useRef<HTMLButtonElement>(null);
  const submitButton = useRef<HTMLButtonElement>(null);
  const priceTitle = useRef<HTMLHeadingElement>(null);
  const id = useId();
  const issue = feedback && isSameTarget(feedback.target, target) ? feedback : null;
  const review = priceReview && isSameTarget(priceReview.target, target) ? priceReview : null;
  const changed = fields.filter(({ key, value }) => {
    const edit = edits[key];
    if (!edit) return false;
    const normalized = normalizedField(target.kind, key, edit.value);
    return normalized !== edit.baseline && normalized !== normalizedField(target.kind, key, value);
  });

  useEffect(() => {
    if (issue && issue.kind !== 'saved') {
      (form.current?.querySelector<HTMLElement>('[aria-invalid="true"]') ?? message.current)?.focus();
    }
  }, [issue]);

  useEffect(() => {
    if (confirming) confirmButton.current?.focus();
  }, [confirming]);

  useEffect(() => {
    if (review) priceTitle.current?.focus();
  }, [review]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSave || confirming || priceReview) return;
    const values = target.kind === 'add' ? fields.filter(({ key }) => key !== 'displayOrder' || edits[key]?.value) : changed;
    if (!values.length) return;

    const changes: Changes = {};
    for (const { key } of values) {
      changes[key] = normalizedField(target.kind, key, edits[key]?.value ?? null);
    }
    if (await save(target, changes)) setEdits({});
  }

  return (
    <form ref={form} className="draft-form" noValidate onSubmit={(event) => void submit(event)}>
      <fieldset className="draft-group" disabled={busy || Boolean(priceReview && !review)}>
        {label && <legend>{label}</legend>}
        {item && (
          <div className="menu-item-meta">
            <p>{item.price === null ? 'ยังไม่ทราบราคา' : `฿${item.price}`}</p>
            {!item.isActive && <p className="access-notice">ปิดใช้งานแล้ว</p>}
          </div>
        )}
        {fields.map(({ key, label: fieldLabel, value, type, help }) => {
          const fieldId = id + '-' + key;
          const error = issue?.fields?.[key];
          const edit = edits[key];
          const baseline = normalizedField(target.kind, key, value);
          const dirty = changed.some((field) => field.key === key);
          const showLatest = reviewing && dirty && edit?.baseline !== baseline;
          const props = {
            id: fieldId,
            name: key,
            value: edit && (dirty || edit.baseline === baseline) ? edit.value : value ?? '',
            'aria-invalid': !!error || undefined,
            'aria-describedby': [help, error && fieldId + '-error', showLatest && fieldId + '-latest'].filter(Boolean).join(' ') || undefined,
            readOnly: readOnly || Boolean(review),
            onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
              const entered = event.target.value;
              setEdits((current) => {
                const next = { ...current };
                if (entered === (value ?? '')) delete next[key];
                else next[key] = { value: entered, baseline };
                return next;
              });
            },
          };
          return (
            <div className="draft-field" key={key}>
              <label htmlFor={fieldId}>{fieldLabel}</label>
              {type === 'textarea' ? <textarea rows={2} {...props} /> : (
                <input {...props} type={type === 'url' ? 'url' : 'text'} aria-required={key === 'name' || undefined}
                  inputMode={type === 'numeric' || type === 'decimal' ? type : undefined} />
              )}
              {error && <p className="draft-field-error" id={fieldId + '-error'}>{error}</p>}
              {showLatest && <p className="home-card-response" id={fieldId + '-latest'}>ค่าที่บันทึกล่าสุด · {value || 'เว้นว่าง'}</p>}
            </div>
          );
        })}
        {!readOnly && <div className="draft-actions">
          <button ref={submitButton} type="submit" disabled={!canSave || confirming || Boolean(review) || (target.kind !== 'add' && !changed.length)}>
            {target.kind === 'restaurant' ? 'บันทึกข้อมูลร้าน' : target.kind === 'add' ? 'เพิ่มเมนู' : 'บันทึกเมนู'}
          </button>
          {item?.isActive && !confirming && !review && (
            <button ref={disableButton} className="draft-secondary" type="button" disabled={!canSave}
              onClick={() => setConfirming(true)}>ปิดใช้งานเมนู</button>
          )}
        </div>}
        {review && !readOnly && (
          <div className="access-notice rsvp-stack" role="group" aria-labelledby={id + '-price-review'}>
            <h3 id={id + '-price-review'} ref={priceTitle} tabIndex={-1}>ทบทวนผลของการเปลี่ยนราคา</h3>
            <p>จาก {review.impact.previousPrice === null ? 'ยังไม่ระบุราคา' : '฿' + review.impact.previousPrice} เป็น {
              review.impact.price === null ? 'ยังไม่ระบุราคา' : '฿' + review.impact.price}</p>
            <p>{review.impact.affectedPaidCount > 0
              ? 'สถานะการชำระเงินของ ' + review.impact.affectedPaidCount + ' บัญชี จะเปลี่ยนเป็นยังไม่จ่าย'
              : 'ไม่มีบัญชีที่แจ้งว่าจ่ายแล้วและได้รับผลจากราคานี้'}</p>
            <div className="draft-actions">
              <button type="button" disabled={!canSave} onClick={async () => {
                if (await save(target, review.changes, review.impact.confirmationToken ?? undefined)) setEdits({});
              }}>ยืนยันและบันทึกราคา</button>
              <button className="draft-secondary" type="button" onClick={() => {
                cancelPriceReview();
                requestAnimationFrame(() => submitButton.current?.focus());
              }}>ยกเลิก</button>
            </div>
          </div>
        )}
        {!readOnly && item?.isActive && confirming && (
          <div className="draft-form-feedback">
            <p className="access-notice" id={id + '-disable'}>ผู้ร่วมงานจะเลือกเมนูนี้ไม่ได้ รายการที่สั่งไว้จะยังอยู่</p>
            <div className="draft-actions">
              <button ref={confirmButton} className="menu-danger" type="button" disabled={!canSave}
                aria-describedby={id + '-disable'}
                onClick={async () => { if (await save(target, { isActive: false })) setConfirming(false); }}>
                ยืนยันปิดใช้งาน
              </button>
              <button className="draft-secondary" type="button" onClick={() => {
                setConfirming(false);
                requestAnimationFrame(() => disableButton.current?.focus());
              }}>กลับไปแก้ไข</button>
            </div>
          </div>
        )}
        {issue && (
          <div className="draft-form-feedback">
            <p ref={message} className="access-notice" tabIndex={-1}
              role={issue.kind === 'saved' || issue.kind === 'review' ? 'status' : 'alert'}>{issue.message}</p>
            {issue.kind === 'stale' && <button className="draft-secondary" type="button" onClick={reload}>โหลดข้อมูลล่าสุด</button>}
            {issue.kind === 'session' && (
              <button className="draft-secondary" type="button" onClick={refreshSession}>รีเฟรชการเข้าสู่ระบบ</button>
            )}
          </div>
        )}
      </fieldset>
    </form>
  );
}

function menuFields(item?: MenuItem): Fields {
  return [
    { key: 'name', label: 'ชื่อเมนู', value: item?.name ?? null },
    { key: 'description', label: 'รายละเอียดเมนู', value: item?.description ?? null, type: 'textarea' },
    { key: 'price', label: 'ราคา (บาท)', value: item?.price ?? null, type: 'decimal', help: priceGuide },
    { key: 'displayOrder', label: 'ลำดับแสดง', value: item ? String(item.displayOrder) : null, type: 'numeric', help: orderGuide },
  ];
}

type ManagerProps = {
  initialMenu: OrganizerMenu;
  eventPath: string;
  csrfToken: string;
  refreshSession: () => void;
};

export function EventMenuManager({ initialMenu, eventPath, csrfToken, refreshSession }: ManagerProps) {
  const [menu, setMenu] = useState(initialMenu);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [priceReview, setPriceReview] = useState<PriceReview | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const [currentCsrf, setCurrentCsrf] = useState(csrfToken);
  const createKeys = useRef(new Map<string, string>());
  const request = useRef<AbortController | null>(null);
  const { state } = useLocation();
  const endpoint = '/api' + eventPath;
  const canSave = menu.canEdit && !busy && feedback?.kind !== 'stale' && feedback?.kind !== 'session';

  useEffect(() => () => request.current?.abort(), []);

  async function save(target: Target, changes: Changes, confirmationToken?: string) {
    if (request.current || !canSave || (priceReview && confirmationToken !== priceReview.impact.confirmationToken)) return false;
    const controller = new AbortController();
    const { signal } = controller;
    request.current = controller;
    setBusy(true);
    setFeedback(null);
    setPriceReview(null);

    const restaurant = target.kind === 'restaurant';
    const add = target.kind === 'add';
    const suffix = restaurant ? '/restaurant' : target.kind === 'item' ? '/menu/' + encodeURIComponent(target.id) : '/menu';
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json', 'X-CSRF-Token': currentCsrf };
      let storageKey: string | undefined;
      if (add) {
        storageKey = await createStorageKey(eventPath, changes);
        let key = createKeys.current.get(storageKey);
        try {
          key ??= sessionStorage.getItem(storageKey) ?? undefined;
        } catch {
          // The in-memory key also covers retry when browser storage is unavailable.
        }
        key ??= crypto.randomUUID();
        createKeys.current.set(storageKey, key);
        try {
          sessionStorage.setItem(storageKey, key);
        } catch {
          // The request remains retryable within this editor.
        }
        headers['Idempotency-Key'] = key;
      }
      const mutation = { ...changes, expectedRevision: menu.revision };
      const options = { headers, cache: 'no-store', redirect: 'error', referrerPolicy: 'origin', signal } as const;
      let response = await fetch(endpoint + suffix, {
        ...options, method: add ? 'POST' : 'PATCH', body: JSON.stringify({ ...mutation, confirmationToken }),
      });
      let { data, error } = await response.json();
      if (error?.code === 'PRICE_AFFECTS_PAYMENT' && !confirmationToken) {
        response = await fetch(endpoint + suffix + '/preview', { ...options, method: 'POST', body: JSON.stringify(mutation) });
        ({ data, error } = await response.json());
        if (signal.aborted) return false;
        if (response.ok) {
          const impact = data as PricePreview;
          if (impact.confirmationToken) setPriceReview({ target, changes, impact });
          else setFeedback({ target, kind: 'stale', message: 'นัดหมายมีการเปลี่ยนแปลง กรุณาโหลดข้อมูลล่าสุด' });
          return false;
        }
      }
      if (signal.aborted) return false;
      if (response.ok) {
        if (storageKey) {
          createKeys.current.delete(storageKey);
          try {
            sessionStorage.removeItem(storageKey);
          } catch {
            // A restricted storage area does not affect the completed save.
          }
        }
        if (restaurant) {
          const { revision, ...saved } = data as RestaurantSave;
          setMenu((current) => ({ ...current, revision, restaurant: saved }));
        } else {
          const { revision, item } = data as MenuSave;
          setMenu((current) => ({
            ...current, revision, items: [...current.items.filter(({ id }) => id !== item.id), item]
              .sort((a, b) => a.displayOrder - b.displayOrder || (a.id < b.id ? -1 : 1)),
          }));
        }
        setFeedback({ target, kind: 'saved', message: restaurant ? 'บันทึกข้อมูลร้านแล้ว' : add ? 'เพิ่มเมนูแล้ว' : 'บันทึกเมนูแล้ว' });
        return true;
      }
      if (response.status === 422) {
        setFeedback({ target, kind: 'error', message: 'กรุณาตรวจสอบข้อมูลที่กรอก', fields: fieldMessages(error?.fields) });
      } else if (response.status === 401 || error?.code === 'INVALID_CSRF') {
        setFeedback({ target, kind: 'session', message: 'เซสชันการเข้าสู่ระบบเปลี่ยนไป กรุณารีเฟรชการเข้าสู่ระบบ' });
      } else if (error?.code === 'STALE_REVISION' || error?.code === 'STALE_CONFIRMATION' || error?.code === 'INVALID_TRANSITION') {
        setFeedback({ target, kind: 'stale', message: 'นัดหมายมีการเปลี่ยนแปลง กรุณาโหลดข้อมูลล่าสุด' });
      } else {
        setFeedback({ target, kind: 'error', message: saveFailed });
      }
    } catch {
      if (!signal.aborted) setFeedback({ target, kind: 'error', message: saveFailed });
    } finally {
      if (!signal.aborted) {
        request.current = null;
        setBusy(false);
      }
    }
    return false;
  }

  async function reload() {
    if (request.current || feedback?.kind !== 'stale') return;
    const controller = new AbortController();
    const { signal } = controller;
    const { target } = feedback;
    request.current = controller;
    setBusy(true);
    try {
      const response = await fetch(endpoint + '/menu', { cache: 'no-store', redirect: 'error', signal });
      if (signal.aborted) return;
      if (response.status === 401) {
        setFeedback({ target, kind: 'session', message: 'เซสชันหมดอายุ กรุณารีเฟรชการเข้าสู่ระบบ' });
        return;
      }
      if (!response.ok) throw new Error('Menu refresh failed');
      const { data } = await response.json();
      if (signal.aborted) return;
      if (!isOrganizerMenu(data)) throw new Error('Invalid organizer menu');
      setMenu(data);
      setReviewing(true);
      setFeedback({ target, kind: 'review', message: 'โหลดข้อมูลล่าสุดแล้ว กรุณาตรวจสอบก่อนบันทึกอีกครั้ง' });
    } catch {
      if (!signal.aborted) setFeedback({ target, kind: 'stale', message: 'โหลดข้อมูลล่าสุดไม่สำเร็จ กรุณาลองอีกครั้ง' });
    } finally {
      if (!signal.aborted) {
        request.current = null;
        setBusy(false);
      }
    }
  }

  async function recoverSession() {
    if (request.current || feedback?.kind !== 'session') return;
    const controller = new AbortController();
    const { signal } = controller;
    const { target } = feedback;
    request.current = controller;
    setBusy(true);
    try {
      const response = await fetch('/api/me', { cache: 'no-store', redirect: 'error', signal });
      if (signal.aborted) return;
      if (response.status === 401) {
        refreshSession();
        return;
      }
      if (!response.ok) throw new Error('Session refresh failed');
      const { data } = await response.json();
      if (signal.aborted) return;
      if (typeof data?.csrfToken !== 'string' || !data.csrfToken) throw new Error('Invalid session response');
      setCurrentCsrf(data.csrfToken);
      setFeedback({ target, kind: 'review', message: 'รีเฟรชการเข้าสู่ระบบแล้ว กรุณากดบันทึกอีกครั้ง' });
    } catch {
      if (!signal.aborted) setFeedback({ target, kind: 'session', message: 'รีเฟรชการเข้าสู่ระบบไม่สำเร็จ กรุณาลองอีกครั้ง' });
    } finally {
      if (!signal.aborted) {
        request.current = null;
        setBusy(false);
      }
    }
  }

  const { restaurant, items } = menu;
  const controls = {
    busy, canSave, readOnly: !menu.canEdit, reviewing, feedback, priceReview, cancelPriceReview: () => setPriceReview(null),
    save, reload: () => void reload(), refreshSession: () => void recoverSession(),
  };
  return (
    <section className="access-panel draft-panel" aria-labelledby="event-menu-title">
      <header className="home-stack">
        <h1 id="event-menu-title">จัดการร้านอาหารและเมนู</h1>
        <p>{menu.title}</p>
        <p className="home-card-response">รุ่นข้อมูลนัดหมาย {menu.revision}</p>
        <Link className="home-action menu-back" to={eventPath} state={{ homePath: state?.homePath }}>กลับไปหน้านัดหมาย</Link>
      </header>
      {!menu.canEdit && <p className="access-notice" role="status">{closed}</p>}
      {busy && <p className="home-card-response" role="status">{feedback?.kind === 'stale' ? 'กำลังโหลดข้อมูลล่าสุด' : 'กำลังบันทึก'}</p>}
      <section className="home-stack" aria-labelledby="restaurant-heading">
        <h2 id="restaurant-heading">ข้อมูลร้านอาหาร</h2>
        <RecordForm {...controls} target={{ kind: 'restaurant' }}
          fields={[
            { key: 'restaurantName', label: 'ชื่อร้าน', value: restaurant.restaurantName },
            { key: 'restaurantAddress', label: 'ที่อยู่ร้าน', value: restaurant.restaurantAddress, type: 'textarea' },
            { key: 'restaurantMapUrl', label: 'ลิงก์แผนที่ร้าน', value: restaurant.restaurantMapUrl, type: 'url' },
            { key: 'restaurantContact', label: 'ข้อมูลติดต่อร้าน', value: restaurant.restaurantContact },
          ]} />
      </section>
      <section className="home-stack" aria-labelledby="menu-heading">
        <h2 id="menu-heading">เมนูอาหาร</h2>
        <p className="home-card-response" id={priceGuide}>ปล่อยราคาว่างเมื่อยังไม่ทราบราคา ใส่ 0 สำหรับรายการฟรี</p>
        <p className="home-card-response" id={orderGuide}>ลำดับเป็นจำนวนเต็มตั้งแต่ 0 ตัวเลขน้อยแสดงก่อน</p>
        {items.length ? (
          <ol className="home-stack" aria-label="รายการเมนู">
            {items.map((item) => (
              <li key={item.id}>
                <RecordForm {...controls} target={{ kind: 'item', id: item.id }} label={item.name} item={item} fields={menuFields(item)} />
              </li>
            ))}
          </ol>
        ) : <p>ยังไม่มีเมนู</p>}
        {initialMenu.canEdit && <RecordForm {...controls} target={{ kind: 'add' }} label="เพิ่มเมนู" fields={menuFields()} />}
      </section>
    </section>
  );
}
