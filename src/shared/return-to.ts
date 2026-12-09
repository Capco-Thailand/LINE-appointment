import { eventViews } from './my-events.ts';

export const unavailableInvitePath = '/invitation-unavailable';

const invitePath = /^\/e\/[A-Za-z0-9_-]{1,256}$/;
const eventPath = /^\/events\/[A-Za-z0-9_-]{1,256}$/;
const dashboardPath = /^\/events\/[A-Za-z0-9_-]{1,256}\/dashboard$/;

export function isCanonicalEventPath(value: unknown): value is string {
  return typeof value === 'string' && eventPath.test(value);
}

export function isHomePath(value: unknown): value is string {
  return value === '/' || eventViews.some((view) => value === '/?view=' + view);
}

export function safeReturnTo(value: unknown): string {
  if (value === unavailableInvitePath || isHomePath(value)) return value;
  return typeof value === 'string' && (invitePath.test(value) || eventPath.test(value) || dashboardPath.test(value))
    ? value : '/';
}
