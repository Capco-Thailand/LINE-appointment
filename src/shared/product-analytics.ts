const productEventNames = [
  'login_success',
  'event_created',
  'event_published',
  'event_duplicated',
  'event_link_shared',
  'event_opened',
  'rsvp_submitted',
  'response_updated',
  'food_order_updated',
  'payment_status_updated',
  'payment_status_reset',
  'dashboard_viewed',
  'summary_copied',
  'event_closed',
  'event_reopened',
  'event_completed',
] as const;

export type ProductEventName = typeof productEventNames[number];
export type ProductAnalyticsSink = (event: { name: ProductEventName }) => unknown;

export function recordProductEvent(sink: ProductAnalyticsSink | undefined, name: ProductEventName) {
  if (!sink || !productEventNames.includes(name)) return;
  try {
    void Promise.resolve(sink({ name })).catch(() => {});
  } catch {
    // Capture is optional and must not affect the application result.
  }
}
