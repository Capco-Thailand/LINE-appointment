import type { EventStatus } from './my-events.ts';

export const lifecycleStatusLabels: Record<EventStatus, string> = {
  DRAFT: 'ฉบับร่าง',
  PUBLISHED: 'เปิดรับคำตอบ',
  CLOSED: 'ปิดรับคำตอบแล้ว',
  COMPLETED: 'นัดหมายเสร็จสิ้น',
  CANCELLED: 'นัดหมายถูกยกเลิก',
};

const dateFormatter = new Intl.DateTimeFormat('th-TH-u-ca-buddhist', {
  timeZone: 'Asia/Bangkok',
  weekday: 'long',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export function formatEventTime(value: string) {
  const parts = Object.fromEntries(dateFormatter.formatToParts(new Date(value)).map(({ type, value }) => [type, value]));
  return `${parts.weekday?.replace(/^วัน/, '') ?? ''} ${parts.day} ${parts.month} ${parts.year} เวลา ${parts.hour}:${parts.minute} น.`;
}
