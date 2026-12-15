import type { EventStatus, RsvpStatus } from './my-events.ts';
import type { FoodAmount } from './event-response.ts';

export type DashboardOrder = {
  menuItemId: string;
  name: string;
  quantity: string;
  notes?: string | null;
};

export type EventDashboard = {
  title: string;
  eventDateTime: string | null;
  restaurantName: string | null;
  locationName: string | null;
  responseDeadline: string | null;
  effectiveStatus: EventStatus;
  viewerRole: 'organizer' | 'participant';
  snapshotAt: string;
  summary: {
    goingCount: string;
    goingAccountCount: number;
    maybeAccountCount: number;
    notGoingAccountCount: number;
    responseAccountCount: number;
  };
  participants: {
    items: {
      id: string;
      displayName: string;
      pictureUrl: string | null;
      rsvpStatus: RsvpStatus;
      guestCount: string;
      updatedAt: string | null;
      foodOrders?: DashboardOrder[];
      foodAmount?: FoodAmount;
      isPaid?: boolean;
    }[];
    nextCursor: string | null;
  };
  food?: {
    items: { menuItemId: string; name: string; quantity: string; knownAmount: string | null }[];
    totalQuantity: string;
    knownSubtotal: string | null;
    unknownItemCount: number;
  };
  payments?: {
    paidAccountCount: number;
    unpaidAccountCount: number;
    completionPercent: number | null;
  };
};

export const summarySections = ['event', 'participants', 'food', 'payments'] as const;
export type SummarySection = (typeof summarySections)[number];
