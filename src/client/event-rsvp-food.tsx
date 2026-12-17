import type { ReactNode } from 'react';
import { quantityNumber, RsvpQuantity } from './rsvp-quantity.tsx';
import { foodAmount, formatSatang, type FoodAmount, type OwnResponseView, type ResponseMenuItem } from '../shared/event-response.ts';

type ResponseFood = NonNullable<OwnResponseView['food']>;

export type FoodEdit = { item: ResponseMenuItem; quantity?: string; notes?: string };

export function foodLines(food: ResponseFood, edits: ReadonlyMap<string, FoodEdit>) {
  const menu = new Map(food.menu.map((item) => [item.id, item]));
  const saved = new Map(food.foodOrders.map((order) => [order.menuItemId, order]));
  for (const { item } of edits.values()) {
    if (!menu.has(item.id)) menu.set(item.id, { ...item, isActive: false });
  }
  return [...menu.values()].map((item) => {
    const edit = edits.get(item.id);
    const order = saved.get(item.id);
    const quantity = edit?.quantity ?? String(order?.quantity ?? 0);
    const value = quantityNumber(quantity);
    const savedQuantity = order?.quantity ?? 0;
    const maximum = item.isActive ? Number.MAX_SAFE_INTEGER : savedQuantity;
    const quantityError = value === null ? 'กรุณาใส่จำนวนเต็มตั้งแต่ 0 ขึ้นไป'
      : value > maximum ? 'เมนูที่ปิดขายแล้วลดจำนวนหรือนำออกได้เท่านั้น' : undefined;
    return {
      item, quantity, value, maximum, quantityError, savedQuantity,
      notes: edit?.notes ?? order?.notes ?? '',
      noteEdited: edit?.notes !== undefined,
      savedNotes: order?.notes ?? '',
      pendingNoteWithoutOrder: !order && edit?.quantity === undefined && Boolean(edit?.notes),
    };
  });
}

type FoodLine = ReturnType<typeof foodLines>[number];

export function foodQuantityId(id: string) {
  return 'rsvp-food-' + encodeURIComponent(id);
}

function baht(amount: string) {
  return '฿' + amount;
}

function lineAmount(price: string | null, quantity: number) {
  if (price === null) return 'ยังไม่ระบุราคา';
  if (price === '0.00') return 'ฟรี ฿0.00';
  return baht(formatSatang(BigInt(price.replace('.', '')) * BigInt(quantity)));
}

export function Amount({ amount }: { amount: FoodAmount | null }) {
  let label: string | undefined;
  if (amount?.totalAmount != null) return <p className="rsvp-food-amount">
    <span>ยอดรวม</span>{' '}<span>{baht(amount.totalAmount)}</span>
  </p>;
  if (amount?.knownSubtotal != null) label = 'ยอดเฉพาะรายการที่ทราบราคา ' + baht(amount.knownSubtotal) + ' ยังไม่ใช่ยอดทั้งหมด';
  else if (amount) label = 'ยังไม่ระบุราคาอาหารที่เลือก';
  return <p className={amount?.hasUnknownPrice ? 'rsvp-food-warning' : 'rsvp-food-amount'}>{label}</p>;
}

export function SavedFood({ food }: { food: ResponseFood }) {
  const items = new Map(food.menu.map((item) => [item.id, item]));
  return (
    <section className="rsvp-stack rsvp-saved-order" aria-labelledby="rsvp-saved-food">
      <h3 id="rsvp-saved-food">สรุปรายการอาหาร</h3>
      {food.foodOrders.length > 0 ? <>
        <ul className="rsvp-food-history">
          {food.foodOrders.map(({ menuItemId, quantity, notes }) => {
            const item = items.get(menuItemId);
            if (!item) return null;
            return (
              <li key={menuItemId}>
                <div className="rsvp-saved-line">
                  <span>{item.name} × {quantity}{item.isActive ? '' : ' · ปิดขายแล้ว'}</span>
                  <span>{lineAmount(item.price, quantity)}</span>
                </div>
                {notes && <p className="rsvp-muted">หมายเหตุ: {notes}</p>}
              </li>
            );
          })}
        </ul>
        {food.amount && <Amount amount={food.amount} />}
      </> : <p className="rsvp-muted">ยังไม่ได้เลือกอาหาร</p>}
    </section>
  );
}

function OrderSummary({ children }: { children: ReactNode }) {
  return (
    <section className="rsvp-stack rsvp-order-summary" aria-labelledby="rsvp-order-summary">
      <h3 id="rsvp-order-summary">สรุปรายการอาหาร</h3>
      {children}
    </section>
  );
}

export function EmptyOrderSummary() {
  return <OrderSummary><p className="rsvp-muted">ยังไม่ได้เลือกอาหาร</p></OrderSummary>;
}

export function FoodFields({ lines, disabled, readOnlyDraft, invalidId, onChange }: {
  lines: FoodLine[];
  disabled: boolean;
  readOnlyDraft: boolean;
  invalidId?: string;
  onChange: (line: FoodLine, field: 'quantity' | 'notes', value: string) => void;
}) {
  const selections = lines.flatMap(({ item, notes, value, quantityError }) =>
    value !== null && value > 0 && !quantityError ? [{ item, notes, quantity: value, price: item.price }] : [],
  );
  const amount = foodAmount(selections);
  const invalid = lines.some(({ quantityError }) => quantityError);
  return (
    <fieldset className="rsvp-stack rsvp-food" disabled={disabled}>
      <legend>รายการอาหาร</legend>
      {lines.length === 0 && <p className="rsvp-muted">ยังไม่มีเมนูอาหารให้เลือก</p>}
      {lines.map((line) => {
        const { item, quantity, value, maximum, quantityError, notes, savedQuantity, noteEdited, pendingNoteWithoutOrder } = line;
        const showUnsavedNote = pendingNoteWithoutOrder || (readOnlyDraft && value === 0 && noteEdited);
        const id = foodQuantityId(item.id);
        const unavailableId = item.isActive ? undefined : id + '-unavailable';
        return (
          <div className="rsvp-stack rsvp-food-item" key={item.id}>
            <RsvpQuantity id={id} label={<>
              จำนวน{item.name}<span className="sr-only"> · </span>
              <span className="rsvp-item-price">{item.price === null ? 'ยังไม่ระบุราคา' : baht(item.price)}</span>
            </>}
              stepLabel={'จำนวน' + item.name} value={quantity} max={maximum}
              invalid={Boolean(quantityError || invalidId === item.id)}
              describedBy={[unavailableId, id + '-error', invalidId === item.id ? 'rsvp-message-text' : undefined].filter(Boolean).join(' ')}
              onChange={(value) => onChange(line, 'quantity', value)} />
            {unavailableId && <p className="rsvp-muted" id={unavailableId}>
              ปิดขายแล้ว · บันทึกไว้ {savedQuantity} รายการ · ลดจำนวนหรือนำออกได้
            </p>}
            <p className="rsvp-error rsvp-live" id={id + '-error'} aria-live="polite">{quantityError}</p>
            {((value !== null && value > 0) || showUnsavedNote) && (
              <>
                <label htmlFor={id + '-note'}>หมายเหตุสำหรับ{item.name} (ไม่บังคับ)</label>
                {showUnsavedNote && <p className="rsvp-muted" id={id + '-pending-note'}>
                  หมายเหตุนี้ยังไม่ได้บันทึก เพราะไม่มีเมนูนี้ในรายการที่เลือก
                </p>}
                <textarea className="rsvp-food-note" id={id + '-note'} rows={2} value={notes}
                  aria-describedby={showUnsavedNote ? id + '-pending-note' : 'rsvp-note-visibility'}
                  onChange={(event) => onChange(line, 'notes', event.currentTarget.value)} />
              </>
            )}
          </div>
        );
      })}
      {lines.some(({ value }) => value !== null && value > 0) && (
        <p className="rsvp-muted" id="rsvp-note-visibility">มีเพียงคุณและผู้จัดนัดหมายที่เห็นหมายเหตุนี้</p>
      )}
      <OrderSummary>
        {!invalid && selections.length > 0 && (
          <ul className="rsvp-food-history">
            {selections.map(({ item, quantity, notes, price }) => (
              <li key={item.id}>
                <div className="rsvp-saved-line">
                  <span>{item.name} × {quantity}</span>
                  <span><span className="sr-only"> · </span>{lineAmount(price, quantity)}</span>
                </div>
                {notes.trim() && <p className="rsvp-muted">หมายเหตุ {notes.trim()}</p>}
              </li>
            ))}
          </ul>
        )}
        <p role="status" aria-atomic="true" className={amount.hasUnknownPrice && !invalid ? 'rsvp-food-warning' : 'rsvp-food-amount'}>
          {invalid ? 'แก้ไขจำนวนอาหารเพื่อดูยอดรวม'
            : selections.length === 0 ? 'ยังไม่ได้เลือกอาหาร'
              : amount.totalAmount !== null ? <><span>รวมค่าอาหาร</span>{' '}<span>{baht(amount.totalAmount)}</span></>
                : amount.knownSubtotal !== null ? 'ยอดเฉพาะรายการที่ทราบราคา ' + baht(amount.knownSubtotal) + ' · ยอดยังไม่ครบ'
                  : 'ยังไม่ระบุราคา'}
        </p>
      </OrderSummary>
    </fieldset>
  );
}
