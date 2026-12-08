const form = document.querySelector('#event-form');
const byId = (id) => document.getElementById(id);
const field = (name) => form.elements.namedItem(name);
const value = (name) => field(name).value.trim();
const menuItems = byId('menu-items');
const timeFormat = new Intl.DateTimeFormat('th-TH', {
  dateStyle: 'long', timeStyle: 'short', timeZone: 'Asia/Bangkok',
});
const bahtFormat = new Intl.NumberFormat('th-TH');
const pricePattern = /^\d+(?:\.\d{1,2})?$/;

function renderSettings() {
  byId('menu').hidden = !field('foodEnabled').checked;
  byId('payment-instructions').hidden = !field('paymentEnabled').checked;
  field('guestLimit').disabled = !field('allowGuests').checked;
}

function clearPreview() {
  byId('preview-start').hidden = false;
  byId('preview-content').hidden = true;
}

form.addEventListener('input', (event) => {
  event.target.removeAttribute('aria-invalid');
  if (event.target.type === 'checkbox') renderSettings();
  clearPreview();
});

byId('add-menu').addEventListener('click', () => {
  const entry = menuItems.querySelector('.menu-item').cloneNode(true);
  delete entry.dataset.inactive;
  entry.querySelector('legend').textContent = `เมนูที่ ${menuItems.children.length + 1}`;
  for (const input of entry.querySelectorAll('input')) {
    input.value = '';
    input.disabled = false;
    input.removeAttribute('aria-invalid');
  }
  entry.querySelector('button').textContent = 'ปิดใช้งานเมนู';
  menuItems.append(entry);
  clearPreview();
  entry.querySelector('.menu-name').focus();
});

menuItems.addEventListener('click', (event) => {
  const button = event.target.closest('[data-toggle-menu]');
  if (!button) return;
  const entry = button.closest('.menu-item');
  const inactive = entry.toggleAttribute('data-inactive');
  for (const input of entry.querySelectorAll('input')) input.disabled = inactive;
  button.textContent = inactive ? 'เปิดใช้งานเมนู' : 'ปิดใช้งานเมนู';
  byId('menu-change').textContent = inactive
    ? 'ปิดใช้งานในต้นแบบแล้ว รายการที่เคยสั่งยังอยู่ในประวัติ'
    : 'เปิดใช้งานเมนูในต้นแบบแล้ว';
  clearPreview();
});

function formError(input, message) {
  input.setAttribute('aria-invalid', 'true');
  byId('form-error').hidden = false;
  byId('form-error').textContent = message;
  byId('form-error').focus();
}

byId('save-draft').addEventListener('click', () => {
  const missing = ['title', 'date', 'time'].find((name) => !value(name));
  if (missing) {
    formError(field(missing), 'กรอกชื่อนัด วัน และเวลาเพื่อจำลองการบันทึก เงื่อนไขแบบร่างที่ยังไม่ครบอยู่ระหว่างทบทวน');
    return;
  }
  byId('form-error').hidden = true;
  byId('draft-feedback').textContent = 'บันทึกแบบร่างในต้นแบบแล้ว ข้อมูลจะอยู่ในหน้านี้จนกว่าจะโหลดใหม่';
});

function activeMenu() {
  return [...menuItems.querySelectorAll('.menu-item:not([data-inactive])')].map((entry) => ({
    name: entry.querySelector('.menu-name'),
    price: entry.querySelector('.menu-price'),
  }));
}

function displayPrice(price) {
  if (!price) return 'ยังไม่ระบุราคา';
  const [baht, fraction = ''] = price.split('.');
  return `฿${bahtFormat.format(BigInt(baht))}.${fraction.padEnd(2, '0')}`;
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const missing = ['title', 'date', 'time'].find((name) => !value(name));
  if (missing) {
    formError(field(missing), 'กรอกชื่อนัด วัน และเวลาก่อนเผยแพร่ ข้อมูลที่กรอกไว้ยังอยู่ในแบบร่าง');
    return;
  }

  const foodEnabled = field('foodEnabled').checked;
  const menu = foodEnabled ? activeMenu() : [];
  if (foodEnabled && !value('restaurant')) {
    formError(field('restaurant'), 'กรอกชื่อร้านอาหารเมื่อเปิดรายการสั่งอาหาร');
    return;
  }
  if (foodEnabled && !menu.some(({ name }) => name.value.trim())) {
    formError(byId('add-menu'), 'เพิ่มเมนูที่เปิดใช้งานอย่างน้อยหนึ่งรายการก่อนเผยแพร่');
    return;
  }
  for (const { name, price } of menu) {
    if (price.validity.badInput || (price.value && !pricePattern.test(price.value))) {
      formError(price, 'กรอกราคาเป็นจำนวนตั้งแต่ 0 บาทและทศนิยมไม่เกินสองตำแหน่ง');
      return;
    }
    if (price.value && !name.value.trim()) {
      formError(name, 'กรอกชื่อเมนูเมื่อระบุราคา');
      return;
    }
  }

  byId('form-error').hidden = true;
  byId('preview-start').hidden = true;
  byId('preview-content').hidden = false;
  byId('preview-title').textContent = value('title');
  byId('preview-date').textContent = timeFormat.format(new Date(`${value('date')}T${value('time')}:00+07:00`));
  byId('preview-location').textContent = value('location') || (foodEnabled ? value('restaurant') : 'ยังไม่ระบุสถานที่');
  const rows = menu.filter(({ name }) => name.value.trim()).map(({ name, price }) => {
    const row = document.createElement('li');
    row.textContent = `${name.value.trim()} · ${displayPrice(price.value)}`;
    return row;
  });
  byId('preview-menu').replaceChildren(...rows);
  byId('preview-heading').focus();
});

byId('publish').addEventListener('click', () => {
  byId('preview-content').hidden = true;
  byId('share').hidden = false;
  byId('draft-status').textContent = 'เผยแพร่แล้วในต้นแบบ';
  byId('share-heading').focus();
});

byId('share-line').addEventListener('click', () => {
  byId('share-feedback').textContent = 'ต้นแบบนี้เปิดตัวเลือกการแชร์ของ LINE ไม่ได้ ให้คัดลอกลิงก์หรือเลือกลิงก์เอง';
});

byId('copy-invite').addEventListener('click', async () => {
  const invite = byId('invite-link');
  try {
    await navigator.clipboard.writeText(invite.value);
    byId('share-feedback').textContent = 'คัดลอกลิงก์ตัวอย่างแล้ว';
  } catch {
    invite.focus();
    invite.select();
    byId('share-feedback').textContent = 'เลือกลิงก์แล้ว คุณสามารถคัดลอกด้วยเมนูหรือแป้นพิมพ์';
  }
});

const statusNames = {
  open: 'เปิดรับคำตอบ', closed: 'ปิดรับคำตอบ', completed: 'เสร็จสิ้น', cancelled: 'ยกเลิกแล้ว',
};

function showEventStatus(status, feedback) {
  for (const section of document.querySelectorAll('[data-event-states]')) {
    section.hidden = !section.dataset.eventStates.split(' ').includes(status);
  }
  byId('event-status').textContent = statusNames[status];
  byId('manage-feedback').textContent = feedback;
  byId('event-status').focus();
}

document.querySelector('[data-close]').addEventListener('click', () => {
  showEventStatus('closed', 'จำลองปิดรับคำตอบแล้ว');
});

document.querySelector('[data-expire]').addEventListener('click', () => {
  showEventStatus('closed', 'ถึงกำหนดปิดรับแล้ว ผู้เข้าร่วมแก้คำตอบและรายการอาหารไม่ได้');
});

byId('reopen').addEventListener('click', () => {
  const deadline = byId('reopen-deadline').value;
  const hasFutureDeadline = deadline && new Date(`${deadline}:00+07:00`).getTime() > Date.now();
  if (!byId('clear-deadline').checked && !hasFutureDeadline) {
    byId('manage-feedback').textContent = 'เลือกกำหนดในอนาคตหรือล้างกำหนดเดิมก่อนเปิดรับคำตอบอีกครั้ง';
    byId('reopen-deadline').focus();
    return;
  }
  showEventStatus('open', 'จำลองเปิดรับคำตอบอีกครั้งแล้ว');
});

for (const button of document.querySelectorAll('[data-next-state]')) {
  button.addEventListener('click', () => showEventStatus(button.dataset.nextState, 'บันทึกสถานะในต้นแบบแล้ว'));
}

byId('make-copy').addEventListener('click', () => {
  for (const name of ['date', 'time', 'deadline']) field(name).value = '';
  byId('share').hidden = true;
  byId('form-error').hidden = true;
  byId('draft-status').textContent = 'สำเนาแบบร่างใหม่';
  byId('draft-feedback').textContent = 'สร้างสำเนาในต้นแบบแล้ว กรุณากรอกวันและเวลาใหม่';
  clearPreview();
  field('date').focus();
});

for (const button of document.querySelectorAll('[data-price-result]')) {
  button.addEventListener('click', () => {
    byId('price-feedback').textContent = button.dataset.priceResult === 'fresh'
      ? 'จำลองบันทึกราคาแล้ว เปลี่ยนสถานะเป็นยังไม่จ่ายเฉพาะ 2 คนที่ได้รับผลกระทบ'
      : 'ข้อมูลเปลี่ยนระหว่างตรวจสอบ ยังไม่ได้เปลี่ยนราคาหรือสถานะชำระเงิน';
  });
}
