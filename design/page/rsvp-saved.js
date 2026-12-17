const byId = (id) => document.getElementById(id);
const scenario = byId('scenario');
const form = byId('edit-form');
const editView = byId('edit-view');
const savedView = byId('saved-view');
const progress = byId('edit-progress');
const error = byId('edit-error');
const message = byId('saved-message');
const refresh = byId('refresh-response');
const save = byId('save-response');
const confirmation = byId('edit-confirmation');
const guests = byId('edit-guests');
const quantity = byId('edit-quantity');
const note = byId('edit-note');
const answer = form.elements.answer;
const prices = new Intl.NumberFormat('th-TH', { style: 'currency', currency: 'THB' });
const statusLabel = { open: 'เปิดรับคำตอบ', closed: 'ปิดรับคำตอบ', completed: 'นัดหมายเสร็จสิ้น', cancelled: 'ยกเลิกนัดหมาย' };
const answerLabel = { going: 'ไป', maybe: 'ยังไม่แน่ใจ', no: 'ไม่ไป' };
const referenceAppearance = new URLSearchParams(location.search).get('appearance') === 'ui05';
const sampleOrders = [
  { name: 'ข้าวผัด', price: 6000, quantity: 1, note: 'ไม่ใส่พริก' },
  { name: referenceAppearance ? 'กะเพราไก่' : 'กะเพราไก่ผัดพริกแห้งพร้อมข้าวหอมมะลิและไข่ดาวกรอบ', price: 7500, quantity: 1, note: 'เผ็ดน้อย' },
];

let saved;
let eventState;
let paid;
let paymentReset;
let obstacle;
let updated;
let pending;

function appendText(parent, tag, text, className) {
  const element = document.createElement(tag);
  element.textContent = text;
  if (className) element.className = className;
  parent.append(element);
}

function renderSaved() {
  const going = saved.answer === 'going';
  const orders = byId('saved-orders');
  const known = saved.orders.filter((item) => item.price !== null);
  const subtotal = prices.format(known.reduce((sum, item) => sum + item.price * item.quantity, 0) / 100);
  byId('event-status').textContent = statusLabel[eventState];
  byId('read-only').hidden = eventState === 'open';
  byId('read-only').textContent = eventState === 'closed'
    ? 'ปิดรับคำตอบแล้ว ดูคำตอบที่บันทึกไว้ได้'
    : 'ดูประวัติคำตอบที่บันทึกไว้ได้';
  byId('saved-answer').textContent = answerLabel[saved.answer];
  byId('saved-guests-row').hidden = !going;
  byId('saved-people-row').hidden = !going;
  byId('saved-guests').textContent = saved.guests + ' คน';
  byId('saved-people').textContent = (saved.guests + 1) + ' คน';
  byId('saved-food').hidden = !going;
  byId('edit-response').hidden = eventState !== 'open';
  byId('saved-updated').textContent = updated ? '3 ธันวาคม 2569 เวลา 13:45 น.' : '2 ธันวาคม 2569 เวลา 13:45 น.';
  byId('saved-updated').dateTime = updated ? '2026-12-03T06:45:00Z' : '2026-12-02T06:45:00Z';
  orders.replaceChildren();
  for (const item of saved.orders) {
    const row = document.createElement('li');
    const heading = document.createElement('div');
    heading.className = 'saved-order-heading';
    appendText(heading, 'span', item.name + ' × ' + item.quantity);
    appendText(heading, 'span', item.price === null ? 'ยังไม่ระบุราคา' : prices.format(item.price * item.quantity / 100), 'saved-price');
    row.append(heading);
    if (item.note) appendText(row, 'p', 'หมายเหตุ: ' + item.note, 'saved-order-note');
    orders.append(row);
  }
  const amount = byId('saved-amount');
  amount.classList.remove('fidelity-order-line');
  amount.textContent = saved.orders.length === 0 ? 'ยังไม่ได้เลือกอาหาร'
    : known.length === 0 ? 'ยังไม่ระบุราคา'
      : known.length < saved.orders.length ? 'ยอดเฉพาะรายการที่ทราบราคา ' + subtotal
        : 'รวมค่าอาหาร ' + subtotal;
  if (referenceAppearance && known.length && known.length === saved.orders.length) {
    amount.classList.add('fidelity-order-line');
    amount.replaceChildren();
    appendText(amount, 'span', 'รวมค่าอาหาร');
    appendText(amount, 'span', subtotal);
  }
  byId('payment').hidden = !going || saved.orders.length === 0;
  const report = byId('report-payment');
  report.hidden = eventState === 'completed' || eventState === 'cancelled';
  report.textContent = paid ? 'แจ้งว่ายังไม่จ่าย' : 'แจ้งว่าจ่ายแล้ว';
  byId('payment-state').textContent = paid ? 'แจ้งว่าจ่ายแล้ว' : 'ยังไม่จ่าย';
  byId('payment-reset').hidden = !paymentReset;
}

function updateEditAvailability() {
  const going = answer.value === 'going';
  byId('edit-going').hidden = !going;
  [guests, quantity, note].forEach((field) => { field.disabled = !going; });
  save.disabled = pending || eventState !== 'open' || !refresh.hidden;
  byId('edit-fields').disabled = pending || !confirmation.hidden || eventState !== 'open';
  byId('cancel-edit').disabled = pending;
}

function openEdit() {
  answer.value = saved.answer;
  guests.value = saved.guests;
  const rice = saved.orders.find((order) => order.name === sampleOrders[0].name);
  quantity.value = rice?.quantity ?? 0;
  note.value = rice?.note ?? '';
  message.textContent = '';
  savedView.hidden = true;
  editView.hidden = false;
  updateEditAvailability();
  byId('edit-heading').focus();
}

function closeEdit(confirmed) {
  editView.hidden = true;
  savedView.hidden = false;
  error.textContent = '';
  progress.textContent = '';
  refresh.hidden = true;
  confirmation.hidden = true;
  renderSaved();
  if (confirmed) {
    message.textContent = 'คุณส่งคำตอบรับแล้ว';
    message.focus();
  } else if (eventState === 'open') {
    byId('edit-response').focus();
  } else {
    byId('summary-heading').focus();
  }
}

function loadScenario(value) {
  clearTimeout(pending);
  pending = null;
  obstacle = ['stale', 'failed', 'deadline'].includes(value) ? value : null;
  eventState = ['closed', 'completed', 'cancelled'].includes(value) ? value : 'open';
  updated = false;
  paid = value === 'completed';
  paymentReset = value === 'reset' || value === 'cancelled';
  const status = value === 'maybe' || value === 'no' ? value : 'going';
  let orders = status === 'going' && value !== 'empty' ? sampleOrders : [];
  if (value === 'free') orders = [{ ...sampleOrders[0], price: 0 }];
  if (value === 'partial') orders = [sampleOrders[0], { ...sampleOrders[1], price: null }];
  if (value === 'unknown') orders = [{ ...sampleOrders[0], price: null }];
  saved = { answer: status, guests: 0, orders };
  byId('payment-feedback').textContent = '';
  message.textContent = value === 'confirmed' ? 'คุณส่งคำตอบรับแล้ว' : '';
  editView.hidden = true;
  savedView.hidden = false;
  error.textContent = '';
  progress.textContent = '';
  refresh.hidden = true;
  confirmation.hidden = true;
  renderSaved();
}

function refreshResponse() {
  if (pending) return;
  if (!editView.hidden) {
    error.textContent = eventState === 'open' ? ''
      : 'ปิดรับคำตอบแล้ว คุณยังทบทวนข้อมูลที่แก้ไว้ได้';
    progress.textContent = eventState === 'open'
      ? 'โหลดข้อมูลล่าสุดแล้ว กรุณาตรวจสอบคำตอบก่อนบันทึก'
      : 'โหลดคำตอบที่บันทึกไว้ล่าสุดแล้ว';
    refresh.hidden = true;
    updateEditAvailability();
    progress.focus();
    return;
  }
  message.textContent = 'โหลดคำตอบล่าสุดแล้ว';
  message.focus();
}

function commitEdit() {
  const nextAnswer = answer.value;
  const rice = saved.orders.find((order) => order.name === sampleOrders[0].name);
  const orderChanged = (rice?.quantity ?? 0) !== quantity.valueAsNumber || nextAnswer !== 'going';
  let orders = saved.orders.filter((order) => order.name !== sampleOrders[0].name);
  if (quantity.valueAsNumber > 0) orders = [{ ...(rice ?? sampleOrders[0]), quantity: quantity.valueAsNumber, note: note.value }, ...orders];
  if (nextAnswer !== 'going') orders = [];
  const next = { answer: nextAnswer, guests: nextAnswer === 'going' ? guests.valueAsNumber : 0, orders };
  confirmation.hidden = true;
  progress.textContent = 'กำลังบันทึกคำตอบ…';
  progress.focus();
  pending = setTimeout(() => {
    pending = null;
    const outcome = obstacle;
    obstacle = null;
    progress.textContent = '';
    if (outcome) {
      if (outcome === 'deadline') eventState = 'closed';
      error.textContent = {
        stale: 'ข้อมูลมีการเปลี่ยนแปลง กรุณาดูข้อมูลล่าสุดก่อนบันทึกอีกครั้ง',
        failed: 'บันทึกคำตอบไม่สำเร็จ คำตอบเดิมยังอยู่ กรุณาลองอีกครั้ง',
        deadline: 'ปิดรับคำตอบแล้ว คำตอบเดิมยังอยู่ คุณยังทบทวนข้อมูลที่แก้ไว้ได้',
      }[outcome];
      refresh.hidden = outcome === 'failed';
      renderSaved();
      updateEditAvailability();
      error.focus();
      return;
    }
    if (paid && orderChanged) {
      paid = false;
      paymentReset = nextAnswer === 'going' && orders.length > 0;
    }
    saved = next;
    updated = true;
    closeEdit(true);
  }, 350);
  updateEditAvailability();
}

scenario.addEventListener('change', () => loadScenario(scenario.value));
byId('edit-response').addEventListener('click', openEdit);
byId('cancel-edit').addEventListener('click', () => closeEdit(false));
byId('refresh-event').addEventListener('click', refreshResponse);
refresh.addEventListener('click', refreshResponse);
form.addEventListener('change', updateEditAvailability);
form.addEventListener('submit', (event) => {
  event.preventDefault();
  if (save.disabled || !confirmation.hidden || !form.reportValidity()) return;
  const removing = answer.value !== 'going' && saved.orders.length > 0;
  const rice = saved.orders.find((order) => order.name === sampleOrders[0].name);
  if (removing || (paid && (rice?.quantity ?? 0) !== quantity.valueAsNumber)) {
    byId('edit-consequence').textContent = removing
      ? 'การเปลี่ยนคำตอบนี้จะล้างรายการอาหารที่บันทึกไว้'
      : 'ยอดค่าอาหารเปลี่ยน ระบบจะปรับสถานะเป็นยังไม่จ่าย';
    confirmation.hidden = false;
    updateEditAvailability();
    byId('cancel-confirmation').focus();
    return;
  }
  commitEdit();
});
byId('confirm-save').addEventListener('click', commitEdit);
byId('cancel-confirmation').addEventListener('click', () => {
  confirmation.hidden = true;
  updateEditAvailability();
  save.focus();
});
byId('report-payment').addEventListener('click', () => {
  if (eventState !== 'open' && eventState !== 'closed') return;
  paid = !paid;
  paymentReset = false;
  byId('payment-feedback').textContent = 'บันทึกสถานะการชำระเงินแล้ว';
  renderSaved();
});

const requested = new URLSearchParams(location.search).get('scenario');
if (Array.from(scenario.options).some((option) => option.value === requested)) scenario.value = requested;
loadScenario(scenario.value);
