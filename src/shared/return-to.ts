import { eventViews } from './my-events.ts';

export const unavailableInvitePath = '/invitation-unavailable';

const invitePath = /^\/e\/[A-Za-z0-9_-]{1,256}$/;
const eventPath = /^\/events\/[A-Za-z0-9_-]{1,256}$/;
const editEventPath = /^\/events\/[A-Za-z0-9_-]{1,256}\/edit$/;
const dashboardPath = /^\/events\/[A-Za-z0-9_-]{1,256}\/dashboard$/;

export function canonicalEventPath(id: string) {
  return '/events/' + encodeURIComponent(id);
}

export function isCanonicalEventPath(value: unknown): value is string {
  return typeof value === 'string' && eventPath.test(value);
}

export function isDraftEditorPath(value: string) {
  return value === '/events/new' || editEventPath.test(value);
}

export function isHomePath(value: unknown): value is string {
  return value === '/' || eventViews.some((view) => value === '/?view=' + view);
}

export function safeReturnTo(value: unknown): string {
  if (value === unavailableInvitePath || isHomePath(value)) return value;
  return typeof value === 'string' && (invitePath.test(value) || eventPath.test(value) || dashboardPath.test(value) || editEventPath.test(value))
    ? value : '/';
}
