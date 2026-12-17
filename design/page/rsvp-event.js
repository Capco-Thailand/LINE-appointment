const scenario = new URLSearchParams(location.search).get('scenario');
const content = document.querySelector('#event-content');
const entry = document.querySelector('#event-entry');
const loading = document.querySelector('#event-loading');
const entryTitle = document.querySelector('#event-entry-title');
const entryError = document.querySelector('#event-entry-error');
const retry = document.querySelector('#event-retry');
const viewTitle = document.querySelector('#view-title');
const response = document.querySelector('#event-response');
const attendees = document.querySelector('#event-attendees');
const refresh = document.querySelector('#event-refresh');
const refreshStatus = document.querySelector('#event-refresh-status');
const refreshError = document.querySelector('#event-refresh-error');
const viewLinks = document.querySelectorAll('.event-views a[href^="#"]');
let failRefresh = scenario === 'refresh-error';

function showView(moveFocus = false) {
  const showingAttendees = location.hash === '#attendees';
  viewTitle.textContent = showingAttendees ? 'ใครไปบ้าง' : 'คำตอบของคุณ';
  response.hidden = showingAttendees;
  attendees.hidden = !showingAttendees;
  for (const link of viewLinks) {
    if (link.hash === (showingAttendees ? '#attendees' : '#response')) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  if (moveFocus && !content.hidden) viewTitle.focus();
}

function showEvent() {
  entry.hidden = true;
  content.hidden = false;
  showView();
}

if (scenario === 'unavailable' || scenario === 'initial-error') {
  entry.hidden = false;
  entryTitle.textContent = scenario === 'unavailable' ? 'ไม่สามารถเปิดนัดหมายนี้ได้' : 'เปิดนัดหมายไม่สำเร็จ';
  entryTitle.hidden = false;
  entryError.hidden = scenario === 'unavailable';
  retry.hidden = scenario === 'unavailable';
} else if (scenario === 'loading') {
  entry.hidden = false;
  loading.hidden = false;
  window.setTimeout(showEvent, 1000);
} else {
  showEvent();
}

if (scenario === 'history') {
  document.querySelector('#event-status').textContent = 'เสร็จสิ้น';
  document.querySelector('#event-deadline').hidden = true;
  document.querySelector('#response-choices').hidden = true;
  document.querySelector('#event-history').hidden = false;
  const home = document.querySelector('#event-home');
  home.href = 'home.html#past';
  home.textContent = 'กลับไปที่นัดหมายที่ผ่านมา';
}

document.querySelector('#event-organizer').hidden = scenario !== 'organizer';
window.addEventListener('hashchange', () => showView(true));
retry.addEventListener('click', () => {
  showEvent();
  document.querySelector('#event-title').setAttribute('tabindex', '-1');
  document.querySelector('#event-title').focus();
});

refresh.addEventListener('click', () => {
  if (refresh.getAttribute('aria-disabled') === 'true') return;
  refresh.setAttribute('aria-disabled', 'true');
  refreshError.hidden = true;
  refreshStatus.textContent = 'กำลังโหลดข้อมูลล่าสุด';
  window.setTimeout(() => {
    refresh.removeAttribute('aria-disabled');
    refreshStatus.textContent = failRefresh ? '' : 'อัปเดตข้อมูลล่าสุดแล้ว';
    refreshError.hidden = !failRefresh;
    failRefresh = false;
  }, 350);
});
