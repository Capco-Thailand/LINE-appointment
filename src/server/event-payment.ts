import { sql } from 'drizzle-orm';
import { eventResponses } from './db/schema.ts';
import { writeTime } from './event-lifecycle.ts';

export function resetPayment() {
  const timestamp = sql`max(coalesce(${eventResponses.paymentUpdatedAt}, 0) + 1, ${writeTime})`;
  const whenPaid = (column: typeof eventResponses.paymentUpdatedAt | typeof eventResponses.paymentResetAt) =>
    sql`case when ${eventResponses.isPaid} = 1 then ${timestamp} else ${column} end`;
  return {
    isPaid: false,
    paymentRevision: sql`${eventResponses.paymentRevision} + 1`,
    paymentUpdatedAt: whenPaid(eventResponses.paymentUpdatedAt),
    paymentResetAt: whenPaid(eventResponses.paymentResetAt),
  };
}
