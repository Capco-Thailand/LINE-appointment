import { and, eq, gt, isNull, not, or, sql } from 'drizzle-orm';
import type { EventStatus } from '../shared/my-events.ts';
import { events } from './db/schema.ts';

export const writeTime = sql<number>`round(unixepoch('subsec') * 1000)`;

export function effectiveStatus(status: EventStatus, deadline: number | null, now: number): EventStatus {
  return status === 'PUBLISHED' && deadline !== null && deadline <= now ? 'CLOSED' : status;
}

// Use inside the D1 mutation or transaction guard. Event access and response ownership are separate predicates.
export function openResponsePredicate(clock = writeTime) {
  return and(eq(events.status, 'PUBLISHED'), or(
    isNull(events.responseDeadline), gt(events.responseDeadline, clock),
  ))!;
}

export function effectivelyClosedEvent() {
  return or(eq(events.status, 'CLOSED'), and(eq(events.status, 'PUBLISHED'), not(openResponsePredicate())));
}
