import type { EventDashboard, SummarySection } from '../shared/event-dashboard.ts';
import { formatEventTime, lifecycleStatusLabels } from '../shared/event-display.ts';

export function eventSummaryText(section: SummarySection, dashboard: Omit<EventDashboard, 'participants'>): string | null {
  const { title, eventDateTime, locationName, restaurantName, effectiveStatus, summary, food, payments } = dashboard;
  const going = 'ยืนยันเข้าร่วม ' + summary.goingCount + ' คน จาก ' + summary.goingAccountCount + ' บัญชี';
  switch (section) {
    case 'event':
      return [
        'สรุปนัดหมาย · ' + title,
        eventDateTime && 'วันและเวลา · ' + formatEventTime(eventDateTime),
        locationName && 'สถานที่ · ' + locationName,
        restaurantName && 'ร้านอาหาร · ' + restaurantName,
        'สถานะ · ' + lifecycleStatusLabels[effectiveStatus],
        going,
      ].filter(Boolean).join('\n');
    case 'participants':
      return [
        'สรุปผู้เข้าร่วม',
        going,
        'ยังไม่แน่ใจ ' + summary.maybeAccountCount + ' บัญชี',
        'ไม่เข้าร่วม ' + summary.notGoingAccountCount + ' บัญชี',
        'ตอบแล้ว ' + summary.responseAccountCount + ' บัญชี',
      ].join('\n');
    case 'food':
      if (!food) return null;
      return [
        'สรุปอาหาร · ' + title,
        ...food.items.map(({ name, quantity, knownAmount }) =>
          name + ' · ' + quantity + ' รายการ · ' + (knownAmount === null ? 'ยังไม่ระบุราคา' : '฿' + knownAmount)),
        !food.items.length && 'ยังไม่มีรายการอาหารจากผู้ที่ยืนยันเข้าร่วม',
        food.knownSubtotal !== null && food.items.length > 0
          && (food.unknownItemCount ? 'ยอดเฉพาะรายการที่ทราบราคา' : 'ค่าอาหารทั้งหมด') + ' ฿' + food.knownSubtotal,
        food.unknownItemCount > 0 && 'มี ' + food.unknownItemCount + ' รายการที่ยังไม่ระบุราคา',
      ].filter(Boolean).join('\n');
    case 'payments':
      if (!payments) return null;
      return summary.goingAccountCount === 0
        ? 'สรุปการชำระเงิน\nยังไม่มีบัญชีที่ยืนยันเข้าร่วม'
        : [
          'สรุปการชำระเงิน',
          'แจ้งว่าจ่ายแล้ว ' + payments.paidAccountCount + ' จาก ' + summary.goingAccountCount + ' บัญชี ที่ยืนยันเข้าร่วม',
          'ยังไม่แจ้งว่าจ่าย ' + payments.unpaidAccountCount + ' บัญชี',
        ].join('\n');
  }
}
