import { eventSnapshotHeader } from '../shared/my-events.ts';

export function readEventSnapshot(response: Response) {
  const header = response.headers.get(eventSnapshotHeader);
  if (!header || !/^\d+$/.test(header)) return null;
  const serverTime = Number(header);
  return Number.isSafeInteger(serverTime) ? { serverTime, receivedAt: performance.now() } : null;
}

export type EventSnapshot = ReturnType<typeof readEventSnapshot>;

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

const bangkokFormatter = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Bangkok',
  calendar: 'iso8601',
  numberingSystem: 'latn',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

export function bangkokDateTime(value: string | number) {
  const parts = Object.fromEntries(bangkokFormatter.formatToParts(new Date(value))
    .map(({ type, value }) => [type, value]));
  return `${parts.year?.padStart(4, '0')}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}`;
}

export function utcDateTime(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const wallTime = value + ':00';
  const wallStamp = Date.parse(wallTime + 'Z');
  if (!Number.isFinite(wallStamp)) return null;

  // Read Bangkok's offset on the selected date, including historical offset changes.
  const guess = wallStamp - 7 * 60 * 60 * 1000;
  const offset = Date.parse(bangkokDateTime(guess) + 'Z') - guess;
  const stamp = wallStamp - offset;
  return Number.isFinite(stamp) && bangkokDateTime(stamp) === wallTime ? new Date(stamp).toISOString() : null;
}
