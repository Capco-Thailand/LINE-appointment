const scenario = document.querySelector("#scenario");
const form = document.querySelector("#response-form");
const choices = document.querySelector("#rsvp-options");
const goingFields = document.querySelector("#going-fields");
const headcount = document.querySelector("#headcount");
const rice = document.querySelector("#rice");
const dessert = document.querySelector("#dessert");
const note = document.querySelector("#rice-note");
const confirmation = document.querySelector("#confirmation");
const confirmReset = document.querySelector("#confirm-reset");
const save = document.querySelector("#save-response");
const refresh = document.querySelector("#refresh-response");
const responseMessage = document.querySelector("#response-message");
const payment = document.querySelector("#payment");
const paymentState = document.querySelector("#payment-state");
const paymentNotice = document.querySelector("#payment-notice");
const paymentMessage = document.querySelector("#payment-message");
const togglePayment = document.querySelector("#toggle-payment");
const baht = new Intl.NumberFormat("th-TH", { style: "currency", currency: "THB" });

let refreshed = false;
let paid = true;
let saved = { rice: 2, dessert: 1, count: 2, answer: "going" };

function orderChanged() {
  return rice.valueAsNumber !== saved.rice || dessert.valueAsNumber !== saved.dessert;
}

function render() {
  const state = scenario.value;
  const going = form.elements.answer.value === "going";
  const responseLocked = state === "closed" || state === "terminal";
  const terminal = state === "terminal";

  document.querySelector("#event-state").textContent = {
    closed: "ปิดรับคำตอบ",
    terminal: "นัดหมายเสร็จสิ้น",
  }[state] || "เปิดรับคำตอบ";
  document.querySelector("#seat-info").textContent = state === "solo"
    ? "ผู้จัดปิดการพาผู้ติดตาม ตอบรับได้ 1 คน"
    : "เลือกได้สูงสุด 4 คนในตัวอย่างนี้ รวมตัวคุณด้วย";
  document.querySelector("#no-going").hidden = going;
  choices.disabled = responseLocked;
  goingFields.hidden = !going;
  goingFields.disabled = responseLocked;
  headcount.readOnly = state === "solo";
  if (headcount.readOnly) headcount.value = "1";
  save.hidden = responseLocked;
  confirmation.hidden = responseLocked || !going || !paid || !orderChanged() || state === "disabled";
  if (confirmation.hidden) confirmReset.checked = false;
  payment.hidden = state === "disabled";
  togglePayment.hidden = terminal || saved.answer !== "going";
  paymentState.textContent = paid ? "จ่ายแล้ว" : "ยังไม่จ่าย";
  togglePayment.textContent = paid ? "แจ้งว่ายังไม่จ่าย" : "แจ้งว่าจ่ายแล้ว";
  paymentNotice.hidden = state !== "reset";
  paymentNotice.textContent = state === "reset"
    ? "ผู้จัดแก้ไขราคา ระบบปรับสถานะเป็นยังไม่จ่ายแล้ว โปรดตรวจสอบยอดอีกครั้ง"
    : "";

  const knownQuantity = rice.valueAsNumber || 0;
  const unknownQuantity = dessert.valueAsNumber || 0;
  const known = baht.format(knownQuantity * 80);
  const subtotal = document.querySelector("#subtotal");
  if (knownQuantity === 0 && unknownQuantity === 0) {
    subtotal.textContent = "ยังไม่ได้เลือกอาหาร";
  } else if (knownQuantity === 0) {
    subtotal.textContent = "ยังไม่ระบุราคา";
  } else if (unknownQuantity > 0) {
    subtotal.textContent = `ยอดเฉพาะรายการที่ทราบราคา ${known} — ยังไม่ใช่ยอดทั้งหมด`;
  } else {
    subtotal.textContent = `ยอดค่าอาหาร ${known}`;
  }
}

scenario.addEventListener("change", () => {
  refreshed = false;
  form.reset();
  form.elements.answer.value = saved.answer;
  headcount.value = saved.count;
  rice.value = saved.rice;
  dessert.value = saved.dessert;
  note.value = saved.note ?? "";
  responseMessage.textContent = scenario.value === "closed" ? "ปิดรับคำตอบแล้ว คุณยังอัปเดตสถานะการชำระเงินของตัวเองได้" : "";
  paymentMessage.textContent = "";
  refresh.hidden = true;
  if (scenario.value === "reset") paid = false;
  render();
});

form.addEventListener("input", render);
form.addEventListener("submit", (event) => {
  event.preventDefault();
  if (!form.reportValidity() || save.hidden) return;
  if (scenario.value === "stale" && !refreshed) {
    responseMessage.textContent = "ข้อมูลมีการเปลี่ยนแปลง กรุณาตรวจสอบข้อมูลล่าสุดก่อนบันทึกอีกครั้ง";
    refresh.hidden = false;
    return;
  }
  if (form.elements.answer.value !== "going") {
    responseMessage.textContent = "ตัวอย่างนี้แสดงผลของการเปลี่ยนคำตอบ การจัดการรายการอาหารเดิมยังรอข้อสรุป";
    return;
  }
  if (scenario.value === "capacity" && headcount.valueAsNumber > 2) {
    responseMessage.textContent = "ที่นั่งไม่พอสำหรับจำนวนที่เลือก ตอนนี้ตอบรับได้สูงสุด 2 คน";
    headcount.focus();
    return;
  }
  if (!confirmation.hidden && !confirmReset.checked) {
    responseMessage.textContent = "กรุณายืนยันการปรับสถานะการชำระเงินก่อนบันทึก";
    confirmReset.focus();
    return;
  }
  if (!confirmation.hidden) paid = false;
  saved = { rice: rice.valueAsNumber, dessert: dessert.valueAsNumber, count: headcount.valueAsNumber, answer: "going", note: note.value };
  document.querySelector("#saved-summary").textContent = `เข้าร่วม · ${saved.count} คน · อาหาร ${saved.rice + saved.dessert} รายการ`;
  document.querySelector("#saved-time").textContent = "ส่งครั้งแรก 11:20 น. · เพิ่งแก้ไขในต้นแบบ";
  responseMessage.textContent = "บันทึกคำตอบตัวอย่างแล้ว";
  render();
});

refresh.addEventListener("click", () => {
  refreshed = true;
  refresh.hidden = true;
  responseMessage.textContent = "อ่านข้อมูลล่าสุดในต้นแบบแล้ว คำตอบที่กำลังแก้ไขยังอยู่ โปรดตรวจสอบก่อนบันทึก";
  save.focus();
});

togglePayment.addEventListener("click", () => {
  if (scenario.value === "stale" && !refreshed) {
    paymentMessage.textContent = "สถานะเดิมยังอยู่ กรุณาดูข้อมูลล่าสุดก่อนลองใหม่";
    refresh.hidden = false;
    return;
  }
  paid = !paid;
  paymentMessage.textContent = "อัปเดตสถานะการชำระเงินตัวอย่างแล้ว";
  render();
});

render();
