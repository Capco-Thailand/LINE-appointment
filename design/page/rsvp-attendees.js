const byId = (id) => document.getElementById(id);
const scenario = byId('scenario');
const filterButtons = Array.from(document.querySelectorAll('[data-filter]'));
const panelButtons = Array.from(document.querySelectorAll('[data-panel]'));
const labels = { all: 'ทั้งหมด', going: 'ไป', maybe: 'ยังไม่แน่ใจ', no: 'ไม่ไป' };
const reference = [
  { name: 'ผู้จัดทดสอบ', initial: 'ผ', state: 'going', headcount: 1, orders: [{ name: 'ข้าวผัด', note: 'ไม่ใส่พริก' }], paid: true },
  { name: 'เพื่อนทดสอบ', initial: 'เ', state: 'going', headcount: 2, orders: [{ name: 'กะเพราไก่', note: 'เผ็ดน้อย' }], paid: false },
];
const later = [
  { name: 'ผู้ร่วมทดสอบชื่อยาวสำหรับตรวจการตัดบรรทัดในหน้าจอ', initial: 'ผ', state: 'maybe' },
  { name: 'เพื่อนที่ไม่สะดวกเข้าร่วม', initial: 'เ', state: 'no' },
];
const changed = { name: 'ผู้ตอบรับหลังอัปเดต', initial: 'ผ', state: 'going', headcount: 1 };
let ticket = 0;
let pages;
let mode;
let activeFilter;
let activePanel;
let history;
let matchingRows;
let busy;
let obstacle;
let exhausted;

function append(parent, tag, text, style) {
  const child = document.createElement(tag);
  child.textContent = text;
  if (style) child.className = style;
  parent.append(child);
  return child;
}

function usePanel(panel) {
  activePanel = panel;
  for (const button of panelButtons) {
    const name = button.dataset.panel;
    button.setAttribute('aria-pressed', String(name === panel));
    byId('panel-' + name).hidden = name !== panel;
  }
  byId('copy-status').textContent = '';
  byId('copy-fallback').hidden = true;
}

function counts() {
  const rows = pages.flat();
  const going = rows.filter((row) => row.state === 'going');
  return {
    all: rows.length,
    going: going.length,
    maybe: rows.filter((row) => row.state === 'maybe').length,
    no: rows.filter((row) => row.state === 'no').length,
    people: going.reduce((total, row) => total + row.headcount, 0),
    paid: going.filter((row) => row.paid).length,
    orders: going.flatMap((row) => row.orders ?? []),
  };
}

function renderCounts() {
  const total = counts();
  byId('total-accounts').textContent = total.going;
  byId('total-guests').textContent = total.people - total.going;
  byId('total-people').textContent = total.people;
  for (const button of filterButtons) {
    const state = button.dataset.filter;
    button.textContent = labels[state] + ' (' + total[state] + ')';
    button.setAttribute('aria-pressed', String(state === activeFilter));
  }
  byId('food-summary').textContent = total.orders.length
    ? total.orders.map((order) => order.name).join(' · ')
    : 'ยังไม่มีรายการอาหารจากผู้ที่ยืนยันเข้าร่วม';
  byId('payment-summary').textContent = total.going
    ? 'แจ้งว่าจ่ายแล้ว ' + total.paid + ' จาก ' + total.going + ' บัญชี'
    : 'ยังไม่มีบัญชีที่ยืนยันเข้าร่วม';
}

function renderRows() {
  const list = byId('participant-rows');
  list.replaceChildren();
  for (const person of matchingRows) {
    const row = append(list, 'li', '', 'attendee-row');
    const avatar = append(row, 'span', person.initial, 'attendee-avatar');
    avatar.setAttribute('aria-hidden', 'true');
    const body = append(row, 'div', '', 'stack');
    append(body, 'strong', person.name);
    const suffix = person.state === 'going' ? ' · ผู้ติดตาม ' + (person.headcount - 1) + ' คน' : '';
    append(body, 'p', labels[person.state] + suffix, 'muted');
    const details = append(body, 'details', '');
    append(details, 'summary', 'ดูรายละเอียดคำตอบ');
    const date = append(details, 'time', 'ตอบล่าสุด 1 ธันวาคม 2569 เวลา 12:15 น.', 'muted');
    date.dateTime = '2026-12-01T05:15:00Z';
    for (const order of person.orders ?? []) {
      append(details, 'p', order.name + ' × 1');
      if (mode === 'organizer') append(details, 'p', 'หมายเหตุอาหาร · ' + order.note, 'muted');
    }
  }
}

function updateControls() {
  const onPage = history.at(-1);
  const laterPages = onPage !== undefined && onPage + 1 < pages.length;
  const moreMatches = activeFilter === 'all' || counts()[activeFilter] > 0;
  byId('previous-page').hidden = history.length <= 1;
  byId('next-page').hidden = !laterPages || !moreMatches || exhausted;
  byId('retry-page').hidden = !byId('list-error').textContent;
  for (const button of [...filterButtons, byId('refresh-event'), byId('previous-page'), byId('next-page'), byId('retry-page')]) {
    button.setAttribute('aria-disabled', String(busy));
  }
}

function showPage(index, appendHistory) {
  const focused = document.activeElement;
  exhausted = index >= pages.length;
  if (exhausted && history.length > 0) {
    byId('filter-status').textContent = 'ไม่พบคำตอบเพิ่มเติม';
    updateControls();
    if (focused?.hidden) byId('filter-status').focus();
    return;
  }
  matchingRows = (pages[index] ?? []).filter((row) => activeFilter === 'all' || row.state === activeFilter);
  if (appendHistory && index < pages.length) history.push(index);
  renderRows();
  const total = counts()[activeFilter];
  byId('filter-status').textContent = total === 0
    ? (activeFilter === 'all' ? 'ยังไม่มีคำตอบ' : 'ไม่มีคำตอบสถานะนี้')
    : matchingRows.length ? 'แสดง ' + matchingRows.length + ' คำตอบในหน้านี้' : 'ไม่พบคำตอบเพิ่มเติม';
  updateControls();
  if (focused?.hidden) byId('filter-status').focus();
}

function nextMatch(start) {
  const match = pages.findIndex((page, index) => index >= start && page.some((row) => activeFilter === 'all' || row.state === activeFilter));
  return match === -1 ? pages.length : match;
}

function readParticipants(start) {
  const current = ++ticket;
  busy = true;
  byId('list-error').textContent = '';
  byId('filter-status').textContent = 'กำลังโหลดรายชื่อ…';
  updateControls();
  setTimeout(() => {
    if (ticket !== current) return;
    busy = false;
    if (obstacle === 'page' && nextMatch(start) > 0 && counts()[activeFilter] > 0) {
      obstacle = null;
      byId('list-error').textContent = 'โหลดรายชื่อไม่สำเร็จ ลองอีกครั้ง';
      byId('filter-status').textContent = matchingRows.length ? 'แสดงรายชื่อล่าสุดที่โหลดสำเร็จ' : '';
      byId('retry-page').dataset.start = String(start);
      updateControls();
      return;
    }
    showPage(nextMatch(start), true);
  }, 200);
}

function setInitial(state) {
  ticket++;
  mode = state;
  activeFilter = 'all';
  pages = state === 'empty' ? [] : ['multipage', 'unanswered', 'page-error'].includes(state)
    ? [reference, later, [changed]] : [reference];
  busy = state === 'loading';
  obstacle = { 'refresh-error': 'refresh', 'page-error': 'page', 'initial-error': 'initial' }[state] ?? null;
  history = [];
  matchingRows = [];
  const unavailable = state === 'unavailable';
  byId('event-card').hidden = unavailable;
  byId('dashboard').hidden = unavailable || busy || state === 'initial-error';
  byId('dashboard-error').hidden = !unavailable && state !== 'initial-error';
  byId('error-heading').textContent = unavailable ? 'ไม่สามารถเข้าถึงนัดหมายนี้ได้' : 'โหลดข้อมูลนัดหมายไม่สำเร็จ';
  byId('dashboard-error-text').textContent = unavailable ? 'ตรวจสอบลิงก์หรือขอให้ผู้จัดส่งคำเชิญใหม่' : 'กรุณาลองโหลดข้อมูลอีกครั้ง';
  byId('retry-dashboard').hidden = unavailable;
  byId('dashboard-status').textContent = busy ? 'กำลังโหลดข้อมูลนัดหมาย…' : '';
  byId('event-status').textContent = {
    closed: 'ปิดรับคำตอบ',
    completed: 'นัดหมายเสร็จสิ้น · ดูประวัติเท่านั้น',
    cancelled: 'นัดหมายถูกยกเลิก · ดูประวัติเท่านั้น',
  }[state] ?? 'เปิดรับคำตอบ';
  byId('return-event').textContent = ['completed', 'cancelled'].includes(state) ? 'กลับไปที่นัดหมายที่ผ่านมา' : 'กลับไปหน้ากิจกรรมของฉัน';
  byId('response-link').href = state === 'unanswered' ? 'rsvp-form.html' : 'rsvp-saved.html';
  byId('list-error').textContent = '';
  usePanel('participants');
  renderCounts();
  showPage(0, true);
}

function refreshDashboard() {
  if (busy) return;
  const current = ++ticket;
  busy = true;
  byId('dashboard-status').textContent = 'กำลังอัปเดตข้อมูล…';
  updateControls();
  setTimeout(() => {
    if (ticket !== current) return;
    busy = false;
    if (obstacle === 'refresh') {
      obstacle = null;
      byId('dashboard-status').textContent = 'อัปเดตข้อมูลไม่สำเร็จ แสดงข้อมูลล่าสุดที่โหลดได้ ลองอีกครั้ง';
      updateControls();
      return;
    }
    if (mode === 'refresh') pages = [reference, [changed]];
    byId('dashboard').hidden = false;
    byId('dashboard-error').hidden = true;
    byId('dashboard-status').textContent = 'อัปเดตข้อมูลแล้ว';
    byId('list-error').textContent = '';
    history = [];
    renderCounts();
    showPage(nextMatch(0), true);
  }, 250);
}

async function copySummary(section) {
  const current = ticket;
  const total = counts();
  const text = {
    event: 'มื้อกลางวันกับเพื่อน · Central World · ยืนยันเข้าร่วม ' + total.people + ' คน',
    participants: 'ยืนยันเข้าร่วม ' + total.going + ' บัญชี · ผู้ติดตาม ' + (total.people - total.going) + ' คน · รวม ' + total.people + ' คน',
    food: byId('food-summary').textContent,
    payments: byId('payment-summary').textContent,
  }[section];
  try {
    await navigator.clipboard.writeText(text);
    if (ticket === current && (activePanel === section || section === 'event')) byId('copy-status').textContent = 'คัดลอกสรุปแล้ว';
  } catch {
    if (ticket !== current || (activePanel !== section && section !== 'event')) return;
    byId('copy-fallback').hidden = false;
    byId('copy-text').value = text;
    byId('copy-text').select();
    byId('copy-status').textContent = 'เลือกข้อความแล้ว คัดลอกด้วยเมนูหรือแป้นพิมพ์ได้เลย';
  }
}

for (const button of filterButtons) button.addEventListener('click', () => {
  if (busy) return;
  activeFilter = button.dataset.filter;
  history = [];
  matchingRows = [];
  renderRows();
  renderCounts();
  if (counts()[activeFilter] === 0) showPage(pages.length, false);
  else readParticipants(0);
});
for (const button of panelButtons) button.addEventListener('click', () => usePanel(button.dataset.panel));
for (const button of document.querySelectorAll('[data-copy]')) button.addEventListener('click', () => void copySummary(button.dataset.copy));
byId('refresh-event').addEventListener('click', refreshDashboard);
byId('retry-dashboard').addEventListener('click', refreshDashboard);
byId('next-page').addEventListener('click', () => { if (!busy) readParticipants((history.at(-1) ?? -1) + 1); });
byId('previous-page').addEventListener('click', () => {
  if (busy || history.length < 2) return;
  history.pop();
  byId('list-error').textContent = '';
  showPage(history.at(-1), false);
});
byId('retry-page').addEventListener('click', () => { if (!busy) readParticipants(Number(byId('retry-page').dataset.start)); });
scenario.addEventListener('change', () => setInitial(scenario.value));
const requested = new URLSearchParams(location.search).get('scenario');
if (Array.from(scenario.options).some((option) => option.value === requested)) scenario.value = requested;
setInitial(scenario.value);
