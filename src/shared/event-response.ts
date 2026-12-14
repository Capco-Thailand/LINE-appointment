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
  expectedEventRevision?: number;
  confirmOrderRemoval?: boolean;
  confirmationToken?: string;
  foodOrders?: FoodOrderInput[];
};

export type FoodOrderInput = {
  menuItemId: string;
  quantity: number;
  notes?: string | null;
};

export type FoodOrder = Required<FoodOrderInput>;

export type ResponseMenuItem = {
  id: string;
  name: string;
  price: string | null;
  isActive: boolean;
};

export type FoodAmount = {
  knownSubtotal: string | null;
  hasUnknownPrice: boolean;
  unknownItemCount: number;
  totalAmount: string | null;
};

export type ResponsePreview = {
  amount: FoodAmount | null;
  obligationChanged: boolean;
  resetsPaid: boolean;
  removesOrders: boolean;
  confirmationToken: string | null;
};

export type OwnPaymentInput = {
  isPaid: boolean;
  paymentRevision: number;
};

export type OwnPayment = OwnPaymentInput & {
  paymentUpdatedAt: string | null;
};

export function canReportPayment(status: EventStatus) {
  return status === 'PUBLISHED' || status === 'CLOSED';
}

export function formatSatang(satang: bigint) {
  return `${satang / 100n}.${String(satang % 100n).padStart(2, '0')}`;
}

export function foodAmount(lines: { quantity: number | bigint; price: string | null }[]): FoodAmount {
  let knownSubtotal = 0n;
  let knownItems = 0;
  let unknownItemCount = 0;
  for (const { quantity, price } of lines) {
    if (!quantity) continue;
    if (price === null) {
      unknownItemCount++;
    } else {
      knownItems++;
      knownSubtotal += BigInt(price.replace('.', '')) * BigInt(quantity);
    }
  }
  const subtotal = formatSatang(knownSubtotal);
  return {
    knownSubtotal: knownItems === 0 && unknownItemCount > 0 ? null : subtotal,
    hasUnknownPrice: unknownItemCount > 0,
    unknownItemCount,
    totalAmount: unknownItemCount > 0 ? null : subtotal,
  };
}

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
  food: { menu: ResponseMenuItem[]; foodOrders: FoodOrder[]; amount: FoodAmount | null } | null;
  payment: OwnPayment | null;
  paymentResetAt: string | null;
  summary: {
    goingCount: number | null;
    goingAccountCount: number;
    maxParticipants: number | null;
  };
};
