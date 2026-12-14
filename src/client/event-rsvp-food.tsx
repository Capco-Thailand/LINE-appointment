import { foodAmount, type FoodAmount, type OwnResponseView, type ResponseMenuItem } from '../shared/event-response.ts';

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
    return {
      item,
      quantity: edit?.quantity ?? String(order?.quantity ?? 0),
      notes: edit?.notes ?? order?.notes ?? '',
      savedQuantity: order?.quantity ?? 0,
      savedNotes: order?.notes ?? '',
      pendingNoteWithoutOrder: !order && edit?.quantity === undefined && Boolean(edit?.notes),
    };
  });
}

type FoodLine = ReturnType<typeof foodLines>[number];

export function quantityNumber(value: string) {
  const number = Number(value);
  return /^[0-9]+$/.test(value) && Number.isSafeInteger(number) ? number : null;
}

export function foodQuantityId(id: string) {
  return 'rsvp-food-' + encodeURIComponent(id);
}

function baht(amount: string) {
  return '฿' + amount;
}

export function Amount({ amount, live }: { amount: FoodAmount | null; live?: boolean }) {
  let label: string | undefined;
  if (amount?.totalAmount != null) label = 'ยอดรวม ' + baht(amount.totalAmount);
  else if (amount?.knownSubtotal != null) label = 'ยอดเฉพาะรายการที่ทราบราคา ' + baht(amount.knownSubtotal) + ' ยังไม่ใช่ยอดทั้งหมด';
  else if (amount) label = 'ยังไม่ระบุราคาอาหารที่เลือก';
  return <p aria-live={live ? 'polite' : undefined} className={amount?.hasUnknownPrice ? 'rsvp-food-warning' : 'rsvp-food-amount'}>{label}</p>;
}

export function SavedFood({ food }: { food: ResponseFood }) {
  const items = new Map(food.menu.map((item) => [item.id, item]));
  return (
    <>
      {food.foodOrders.length > 0 && (
        <ul className="rsvp-food-history">
          {food.foodOrders.map(({ menuItemId, quantity, notes }) => {
            const item = items.get(menuItemId);
            if (!item) return null;
            return (
              <li key={menuItemId}>
                <p>{item.name} · {quantity} รายการ{item.isActive ? '' : ' · ปิดขายแล้ว'}</p>
                {notes && <p className="rsvp-muted">หมายเหตุ: {notes}</p>}
              </li>
            );
          })}
        </ul>
      )}
      {food.amount && <Amount amount={food.amount} />}
    </>
  );
}

export function FoodFields({ lines, disabled, invalidId, onChange }: {
  lines: FoodLine[];
  disabled: boolean;
  invalidId?: string;
  onChange: (line: FoodLine, field: 'quantity' | 'notes', value: string) => void;
}) {
  const priced = lines.map(({ item, quantity }) => ({ price: item.price, quantity: quantityNumber(quantity) }));
  const amount = priced.every((line) => line.quantity !== null)
    ? foodAmount(priced.map(({ price, quantity }) => ({ price, quantity: quantity ?? 0 }))) : null;
  return (
    <fieldset className="rsvp-stack rsvp-food" disabled={disabled}>
      <legend>รายการอาหาร</legend>
      {lines.length > 0
        ? <p className="rsvp-muted">ใส่ 0 เพื่อไม่เลือกเมนูนั้น</p>
        : <p className="rsvp-muted">ยังไม่มีเมนูอาหารให้เลือก</p>}
      {lines.map((line) => {
        const { item, quantity, notes, savedQuantity, pendingNoteWithoutOrder } = line;
        const id = foodQuantityId(item.id);
        const invalid = invalidId === item.id;
        const unavailableId = item.isActive ? '' : id + '-unavailable';
        return (
          <div className="rsvp-stack rsvp-food-item" key={item.id}>
            <label htmlFor={id}>{item.name} · {item.price === null ? 'ยังไม่ระบุราคา' : baht(item.price)}</label>
            {unavailableId && <p className="rsvp-muted" id={unavailableId}>
              ปิดขายแล้ว · บันทึกไว้ {savedQuantity} รายการ · ลดจำนวนหรือนำออกได้
            </p>}
            <input className="rsvp-count" id={id} type="number" inputMode="numeric" min={0}
              max={item.isActive ? Number.MAX_SAFE_INTEGER : savedQuantity} step={1} value={quantity}
              aria-invalid={invalid || undefined}
              aria-describedby={[unavailableId, invalid ? 'rsvp-message' : ''].filter(Boolean).join(' ') || undefined}
              onChange={(event) => onChange(line, 'quantity', event.currentTarget.value)} />
            {(Number(quantity) > 0 || pendingNoteWithoutOrder) && (
              <>
                <label htmlFor={id + '-note'}>หมายเหตุสำหรับ{item.name} (ไม่บังคับ)</label>
                {pendingNoteWithoutOrder && <p className="rsvp-muted" id={id + '-pending-note'}>
                  หมายเหตุนี้ยังไม่ได้บันทึก เพราะไม่มีเมนูนี้ในรายการที่เลือก
                </p>}
                <textarea className="rsvp-food-note" id={id + '-note'} rows={2} value={notes}
                  aria-describedby={pendingNoteWithoutOrder ? id + '-pending-note' : 'rsvp-note-visibility'}
                  onChange={(event) => onChange(line, 'notes', event.currentTarget.value)} />
              </>
            )}
          </div>
        );
      })}
      {lines.some(({ quantity }) => Number(quantity) > 0) && (
        <p className="rsvp-muted" id="rsvp-note-visibility">มีเพียงคุณและผู้จัดนัดหมายที่เห็นหมายเหตุนี้</p>
      )}
      <Amount amount={amount} live />
    </fieldset>
  );
}
