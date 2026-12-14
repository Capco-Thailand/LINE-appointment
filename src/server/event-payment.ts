import { sql } from 'drizzle-orm';
import { eventResponses } from './db/schema.ts';
import { writeTime } from './event-lifecycle.ts';

const paymentTimestamp = sql`max(coalesce(${eventResponses.paymentUpdatedAt}, 0) + 1, ${writeTime})`;
const nextPaymentRevision = sql`${eventResponses.paymentRevision} + 1`;

export function reportPayment(isPaid: boolean) {
  return { isPaid, paymentRevision: nextPaymentRevision, paymentUpdatedAt: paymentTimestamp };
}

export function resetPayment() {
  const whenPaid = (column: typeof eventResponses.paymentUpdatedAt | typeof eventResponses.paymentResetAt) =>
    sql`case when ${eventResponses.isPaid} = 1 then ${paymentTimestamp} else ${column} end`;
  return {
    isPaid: false,
    paymentRevision: nextPaymentRevision,
    paymentUpdatedAt: whenPaid(eventResponses.paymentUpdatedAt),
    paymentResetAt: whenPaid(eventResponses.paymentResetAt),
  };
}
