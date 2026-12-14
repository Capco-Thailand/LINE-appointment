import type { EventStatus, RsvpStatus } from './my-events.ts';

export const rsvpLabels = {
  GOING: 'เข้าร่วม',
  MAYBE: 'ยังไม่แน่ใจ',
  NOT_GOING: 'ไม่เข้าร่วม',
} satisfies Record<RsvpStatus, string>;

export function isRsvpStatus(value: unknown): value is RsvpStatus {
  return typeof value === 'string' && Object.hasOwn(rsvpLabels, value);
}

export type RsvpInput = {
  rsvpStatus: RsvpStatus;
  guestCount: number;
  expectedRevision: number | null;
  confirmOrderRemoval?: boolean;
};

export type OwnResponseView = {
  response: {
    rsvpStatus: RsvpStatus;
    guestCount: number;
    createdAt: string;
    updatedAt: string;
    hasFoodOrders: boolean;
  } | null;
  expectedRevision: number | null;
  revision: number;
  effectiveStatus: EventStatus;
  eventDateTime: string | null;
  locationName: string | null;
  responseDeadline: string | null;
  allowAdditionalGuests: boolean;
  maxGuestsPerResponse: number | null;
  maxHeadcount: number;
  summary: {
    goingCount: number | null;
    goingAccountCount: number;
    maxParticipants: number | null;
  };
};
