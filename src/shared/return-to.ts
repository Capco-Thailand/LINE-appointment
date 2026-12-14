import { eventViews } from './my-events.ts';

export const unavailableInvitePath = '/invitation-unavailable';

const invitePath = /^\/e\/[A-Za-z0-9_-]{1,256}$/;
const eventPath = /^\/events\/[A-Za-z0-9_-]{1,256}$/;
const editorPath = /^\/events\/[A-Za-z0-9_-]{1,256}\/(edit|menu|preview|manage)$/;
const eventSharePath = /^\/events\/[A-Za-z0-9_-]{1,256}\/share$/;
const dashboardPath = /^\/events\/[A-Za-z0-9_-]{1,256}\/dashboard$/;

export function canonicalEventPath(id: string) {
  return '/events/' + encodeURIComponent(id);
}

export function isInvitationPath(value: unknown): value is string {
  return typeof value === 'string' && invitePath.test(value);
}

export function isCanonicalEventPath(value: unknown): value is string {
  return typeof value === 'string' && eventPath.test(value);
}

export function isOrganizerEditorPath(value: string) {
  return value === '/events/new' || editorPath.test(value);
}

export function isHomePath(value: unknown): value is string {
  return value === '/' || eventViews.some((view) => value === '/?view=' + view);
}

export function safeReturnTo(value: unknown): string {
  if (value === unavailableInvitePath || isHomePath(value)) return value;
  return typeof value === 'string' && (isInvitationPath(value) || eventPath.test(value) || dashboardPath.test(value) || eventSharePath.test(value) || isOrganizerEditorPath(value))
    ? value : '/';
}
