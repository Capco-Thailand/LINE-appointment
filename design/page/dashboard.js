const scenario = document.querySelector("#scenario");
const viewButtons = [...document.querySelectorAll("[data-view]")];
const feedback = document.querySelector("#feedback");
const refresh = document.querySelector("#refresh");
const copyPreview = document.querySelector("#copy-preview");
const copyText = document.querySelector("#copy-text");
const copyMessage = document.querySelector("#copy-message");

let view = "attendees";
let refreshTimer;

function setView(nextView) {
  view = nextView;
  for (const button of viewButtons) {
    const active = button.dataset.view === view;
    button.setAttribute("aria-pressed", String(active));
    button.classList.toggle("primary", active);
    document.getElementById(button.dataset.view).hidden = !active;
  }
}

function render() {
  const state = scenario.value;
  const empty = state === "empty";
  const zero = state === "zero" || empty;
  const loading = state === "loading";
  const unavailable = state === "error" || loading;
  const paymentDisabled = state === "disabled";

  if (paymentDisabled && view === "payments") setView("attendees");
  document.querySelector("#payments-tab").hidden = paymentDisabled;
  document.querySelector("#counts").textContent = zero ? "0 คนจาก 0 บัญชีที่ยืนยันเข้าร่วม" : "5 คนจาก 2 บัญชีที่ยืนยันเข้าร่วม";
  document.querySelector("#attendee-list").hidden = empty;
  document.querySelector("#attendee-empty").hidden = !empty;
  for (const row of document.querySelectorAll("#attendee-list li")) row.hidden = zero && !row.textContent.includes("ยังไม่แน่ใจ");
  document.querySelector("#organizer-note").hidden = state !== "organizer";
  document.querySelector("#food-summary").hidden = zero;
  document.querySelector("#food-empty").hidden = !zero;
  document.querySelector("#payment-progress").hidden = zero;
  document.querySelector("#payment-empty").hidden = !zero;

  const history = document.querySelector("#history-state");
  history.hidden = state !== "completed" && state !== "cancelled";
  history.textContent = state === "completed" ? "นัดหมายเสร็จสิ้น · ดูประวัติเท่านั้น" : "นัดหมายถูกยกเลิก · ดูประวัติเท่านั้น";
  document.querySelector("#summaries").hidden = unavailable;
  document.querySelector("#counts").hidden = unavailable;
  document.querySelector("#last-updated").hidden = unavailable;
  document.querySelector("[data-copy=event]").disabled = unavailable;
  refresh.disabled = loading;
  feedback.hidden = !unavailable;
  feedback.textContent = loading ? "กำลังอัปเดตข้อมูลสรุป…" : "อัปเดตข้อมูลสรุปไม่สำเร็จ ลองกดอัปเดตข้อมูลอีกครั้ง";
}

function copySummary(kind) {
  const zero = scenario.value === "zero" || scenario.value === "empty";
  if (kind === "event") return `มื้อกลางวันวันศุกร์ · ร้านบ้านใบชา\nยืนยันเข้าร่วม ${zero ? "0 คนจาก 0 บัญชี" : "5 คนจาก 2 บัญชี"}`;
  if (kind === "attendees") return zero ? "ยังไม่มีคนยืนยันเข้าร่วม" : "ยืนยันเข้าร่วม 5 คนจาก 2 บัญชี";
  if (kind === "food") return zero ? "ยังไม่มีรายการอาหารจากผู้ที่ยืนยันเข้าร่วม" : "ข้าวกะเพรา 2 รายการ ฿160.00\nของหวานประจำวัน 1 รายการ ยังไม่ระบุราคา\nยอดเฉพาะรายการที่ทราบราคา ฿160.00";
  return zero ? "ยังไม่มีบัญชีที่ยืนยันเข้าร่วม" : "แจ้งว่าจ่ายแล้ว 1 จาก 2 บัญชีที่ยืนยันเข้าร่วม";
}

for (const button of viewButtons) {
  button.addEventListener("click", () => {
    setView(button.dataset.view);
    copyPreview.hidden = true;
  });
}

scenario.addEventListener("change", () => {
  window.clearTimeout(refreshTimer);
  copyPreview.hidden = true;
  render();
});

refresh.addEventListener("click", () => {
  const previous = scenario.value;
  scenario.value = "loading";
  copyPreview.hidden = true;
  render();
  refreshTimer = window.setTimeout(() => {
    scenario.value = previous === "error" ? "normal" : previous;
    document.querySelector("#last-updated").textContent = "เพิ่งอัปเดตในต้นแบบ";
    render();
    feedback.hidden = false;
    feedback.textContent = "อัปเดตข้อมูลตัวอย่างแล้ว";
  }, 450);
});

for (const button of document.querySelectorAll("[data-copy]")) {
  button.addEventListener("click", async () => {
    copyText.value = copySummary(button.dataset.copy);
    copyPreview.hidden = false;
    copyText.focus();
    copyText.select();
    try {
      await navigator.clipboard.writeText(copyText.value);
      copyMessage.textContent = "คัดลอกสรุปตัวอย่างแล้ว";
    } catch {
      copyMessage.textContent = "เลือกข้อความแล้ว ใช้คำสั่งคัดลอกบนอุปกรณ์ของคุณ";
    }
  });
}

const historyScenario = new URLSearchParams(window.location.search).get("state");
if (historyScenario === "completed" || historyScenario === "cancelled") {
  scenario.value = historyScenario;
}
setView("attendees");
render();
