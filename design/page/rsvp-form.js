const formPreview = new URLSearchParams(location.search);
const scenario = formPreview.get('scenario') ?? 'unanswered';
const fidelity = formPreview.get('appearance') === 'ui05';
const form = document.querySelector('#rsvp-form');
const attendance = document.querySelector('#attendance');
const guests = document.querySelector('#guests');
const guestStepper = document.querySelector('#guest-stepper');
const guestCount = document.querySelector('#guest-count');
const guestLimit = document.querySelector('#guest-limit');
const peopleTotal = document.querySelector('#people-total');
const food = document.querySelector('#food');
const menu = document.querySelector('#menu');
const orderLines = document.querySelector('#order-lines');
const orderTotal = document.querySelector('#order-total');
const orderSummary = orderTotal.closest('section');
if (fidelity) food.after(orderSummary);
const save = document.querySelector('#save-response');
const hint = document.querySelector('#save-hint');
const status = document.querySelector('#form-status');
const error = document.querySelector('#form-error');
const retry = document.querySelector('#retry');
const confirmation = document.querySelector('#confirmation');
const confirmationCopy = document.querySelector('#confirmation-copy');
const editing = ['editing', 'prices', 'paid'].includes(scenario);
const price = new Intl.NumberFormat('th-TH', { style: 'currency', currency: 'THB' });
const formatBaht = (satang) => price.format(satang / 100);
const isCount = (value) => Number.isSafeInteger(value) && value >= 0;
let maximumGuests = scenario === 'no-guests' ? 0 : 3;
let pending = false;
let confirmed = false;
let requiresRetry = false;
let forceConflict = scenario === 'conflict';
let saved = editing ? { attendance: 'going', counts: [1, 1] } : null;
let wasPaid = scenario === 'paid';

const items = [
  { name: 'ข้าวผัด', satang: 6000, count: editing ? 1 : 0, note: editing ? 'ไม่ใส่พริก' : '' },
  { name: 'กะเพราไก่', satang: 7500, count: editing ? 1 : 0, note: '' },
];
if (scenario === 'prices') {
  items.push(
    { name: 'น้ำดื่ม', satang: 0, count: 0, note: '' },
    { name: 'ขนมประจำวัน', satang: null, count: 1, note: '' },
    { name: 'เมนูตามฤดูกาล', satang: 4000, count: 1, note: '', maximum: 1 },
  );
}

const rows = items.map((item, index) => {
  const row = document.querySelector('#food-row').content.firstElementChild.cloneNode(true);
  const quantity = row.querySelector('[data-quantity]');
  const note = row.querySelector('[data-note]');
  row.querySelector('[data-name]').textContent = item.name;
  row.querySelector('[data-price]').textContent = item.satang === null ? 'ยังไม่ระบุราคา' : formatBaht(item.satang);
  row.querySelector('[data-step="-1"]').setAttribute('aria-label', 'ลดจำนวน' + item.name);
  row.querySelector('[data-step="1"]').setAttribute('aria-label', 'เพิ่มจำนวน' + item.name);
  row.querySelector('[data-inactive]').hidden = item.maximum === undefined;
  quantity.setAttribute('aria-label', 'จำนวน' + item.name);
  quantity.value = item.count;
  if (item.maximum !== undefined) quantity.max = item.maximum;
  note.id = 'food-note-' + index;
  note.value = item.note;
  row.querySelector('[data-note-label]').htmlFor = note.id;
  menu.append(row);
  return { row, quantity, note, item };
});

function stepper(group, input, max) {
  const value = input.valueAsNumber;
  group.querySelector('[data-step="-1"]').disabled = !isCount(value) || value === 0;
  group.querySelector('[data-step="1"]').disabled = !isCount(value) || value >= max;
}

function render() {
  const selected = form.elements.attendance.value;
  const going = selected === 'going';
  attendance.disabled = pending || !confirmation.hidden;
  guests.hidden = !going;
  guests.disabled = !going || attendance.disabled;
  guestStepper.hidden = scenario === 'no-guests';
  guestCount.max = maximumGuests;
  const additional = guestCount.valueAsNumber;
  guestCount.setAttribute('aria-invalid', String(!isCount(additional) || additional > maximumGuests));
  guestLimit.textContent = scenario === 'no-guests'
    ? 'นัดนี้ตอบรับได้เฉพาะตัวคุณ'
    : 'พาผู้ติดตามได้สูงสุด ' + maximumGuests + ' คน';
  peopleTotal.textContent = isCount(additional) ? 'รวม ' + (additional + 1) + ' คน' : 'กรุณากรอกจำนวนเต็มตั้งแต่ 0';
  stepper(guestStepper, guestCount, maximumGuests);
  food.hidden = !going || scenario === 'no-food';
  food.disabled = food.hidden || attendance.disabled;

  const selections = [];
  for (const { row, quantity, note, item } of rows) {
    const value = quantity.valueAsNumber;
    const max = item.maximum ?? Number.MAX_SAFE_INTEGER;
    row.querySelector('[data-notes]').hidden = !isCount(value) || value === 0;
    quantity.setAttribute('aria-invalid', String(!isCount(value) || value > max));
    stepper(row, quantity, max);
    if (isCount(value) && value > 0 && value <= max) selections.push({ item, value, note: note.value.trim() });
  }
  orderLines.replaceChildren(...selections.map(({ item, value, note }) => {
    const line = document.createElement('li');
    const itemLabel = item.name + ' × ' + value;
    const amountLabel = item.satang === null ? 'ยังไม่ระบุราคา' : formatBaht(item.satang * value);
    if (fidelity) {
      const breakdown = document.createElement('div');
      const amount = document.createElement('span');
      breakdown.className = 'fidelity-order-line';
      amount.textContent = amountLabel;
      breakdown.append(document.createTextNode(itemLabel), amount);
      line.append(breakdown);
    } else line.textContent = itemLabel + ' · ' + amountLabel;
    if (note) {
      const details = document.createElement('p');
      details.className = 'muted';
      details.textContent = 'หมายเหตุ ' + note;
      line.append(details);
    }
    return line;
  }));
  const priced = selections.filter(({ item }) => item.satang !== null);
  const total = priced.reduce((sum, { item, value }) => sum + item.satang * value, 0);
  orderTotal.textContent = !selections.length ? 'ยังไม่ได้เลือกอาหาร'
    : !priced.length ? 'ยังไม่ระบุราคา'
      : priced.length < selections.length ? 'ยอดเฉพาะรายการที่ทราบราคา ' + formatBaht(total) + ' · ยอดยังไม่ครบ'
        : 'รวมค่าอาหาร ' + formatBaht(total);

  if (fidelity) {
    orderSummary.hidden = scenario === 'no-food' || Boolean(selected && !going);
    if (selections.length && priced.length === selections.length) {
      const amount = document.createElement('span');
      amount.textContent = formatBaht(total);
      orderTotal.classList.add('fidelity-order-line');
      orderTotal.replaceChildren(document.createTextNode('รวมค่าอาหาร '), amount);
    } else orderTotal.classList.remove('fidelity-order-line');
  }

  const invalid = going && (guestCount.getAttribute('aria-invalid') === 'true'
    || (!food.hidden && rows.some(({ quantity }) => quantity.getAttribute('aria-invalid') === 'true')));
  save.disabled = !selected || attendance.disabled || requiresRetry || invalid;
  hint.textContent = pending ? 'กำลังบันทึกคำตอบ…'
    : !selected ? 'เลือกคำตอบก่อนบันทึก'
      : requiresRetry ? 'ดูข้อมูลล่าสุดก่อนบันทึกอีกครั้ง'
        : invalid ? 'แก้ไขจำนวนให้ตรงตามเงื่อนไขก่อนบันทึก' : '';
}

function submit() {
  if (save.disabled) return;
  const selected = form.elements.attendance.value;
  const counts = rows.map(({ quantity }) => quantity.valueAsNumber);
  const departure = saved?.attendance === 'going' && selected !== 'going' && saved.counts.some((value) => value > 0);
  const knownAmount = (quantities) => items.reduce((sum, item, index) => sum + (item.satang ?? 0) * (quantities[index] ?? 0), 0);
  const paymentChange = wasPaid && (departure || knownAmount(saved.counts) !== knownAmount(counts));
  if (!confirmed && (departure || paymentChange)) {
    confirmationCopy.textContent = [
      departure && 'ระบบจะล้างรายการอาหารที่เลือกไว้',
      paymentChange && 'สถานะการชำระเงินจะเปลี่ยนเป็นยังไม่ได้จ่าย',
    ].filter(Boolean).join(' และ');
    confirmation.hidden = false;
    render();
    document.querySelector('#confirmation-title').focus();
    return;
  }
  pending = true;
  error.hidden = true;
  status.textContent = 'กำลังบันทึกคำตอบ';
  render();
  window.setTimeout(() => {
    pending = false;
    confirmed = false;
    if (forceConflict) {
      forceConflict = false;
      requiresRetry = true;
      retry.hidden = error.hidden = false;
      error.textContent = 'จำนวนที่ว่างเปลี่ยนแล้ว กรุณาดูข้อมูลล่าสุด คำตอบที่กำลังแก้ไขยังอยู่';
      status.textContent = '';
      retry.focus();
    } else {
      saved = { attendance: selected, counts: selected === 'going' && !food.hidden ? counts : [] };
      if (departure || paymentChange) wasPaid = false;
      status.textContent = 'บันทึกคำตอบตัวอย่างแล้ว';
    }
    render();
  }, 450);
}

form.addEventListener('input', render);
form.addEventListener('click', (event) => {
  const button = event.target.closest('[data-step]');
  if (!button || button.disabled) return;
  const input = button.closest('.quantity').querySelector('input');
  input.value = input.valueAsNumber + Number(button.dataset.step);
  render();
});
form.addEventListener('submit', (event) => {
  event.preventDefault();
  submit();
});
document.querySelector('#cancel-confirmation').addEventListener('click', () => {
  confirmation.hidden = true;
  render();
  save.focus();
});
document.querySelector('#confirm-save').addEventListener('click', () => {
  confirmation.hidden = true;
  confirmed = true;
  render();
  submit();
});
retry.addEventListener('click', () => {
  maximumGuests = 1;
  requiresRetry = false;
  retry.hidden = error.hidden = true;
  status.textContent = 'โหลดข้อมูลล่าสุดแล้ว ตรวจสอบจำนวนผู้ติดตามก่อนบันทึก';
  render();
  if (!guests.hidden) guestCount.focus();
});
if (editing) {
  form.elements.attendance.value = 'going';
  guestCount.value = '1';
}
render();
