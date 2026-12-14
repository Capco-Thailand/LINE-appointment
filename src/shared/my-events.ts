export const eventSnapshotHeader = 'X-Event-Snapshot-Time';

export const eventViews = ['created', 'joined', 'past'] as const;

export type EventView = (typeof eventViews)[number];
export type EventStatus = 'DRAFT' | 'PUBLISHED' | 'CLOSED' | 'COMPLETED' | 'CANCELLED';
export type RsvpStatus = 'GOING' | 'MAYBE' | 'NOT_GOING';

export function isEventView(value: unknown): value is EventView {
  return eventViews.some((view) => view === value);
}

export type EventCard = {
  id: string;
  canonicalPath: string;
  title: string;
  eventDateTime: string | null;
  locationName: string | null;
  restaurantName: string | null;
  effectiveStatus: EventStatus;
  goingCount: number;
  rsvpStatus: RsvpStatus | null;
  isPaid: boolean | null;
};

export type EventCardPage = { items: EventCard[]; nextCursor: string | null };
