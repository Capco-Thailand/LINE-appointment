import type { RestaurantDetails } from './event-menu.ts';

export type EventDraftFields = {
  title: string;
  description: string | null;
  eventDateTime: string | null;
  locationName: string | null;
  locationUrl: string | null;
  responseDeadline: string | null;
  maxParticipants: number | null;
  allowAdditionalGuests: boolean;
  maxGuestsPerResponse: number | null;
  enableFoodOrdering: boolean;
  enablePaymentTracking: boolean;
  paymentInstructions: string | null;
};

export type EventDraft = EventDraftFields & RestaurantDetails & {
  id: string;
  canonicalPath: string;
  status: 'DRAFT';
  effectiveStatus: 'DRAFT';
  viewerRole: 'organizer';
  revision: number;
  allowedActions: ['edit', 'manageRestaurantMenu', 'duplicate'];
};

export function isEventDraft(value: unknown): value is EventDraft {
  if (!value || typeof value !== 'object') return false;
  const draft = value as Partial<EventDraft>;
  return draft.status === 'DRAFT' && draft.effectiveStatus === 'DRAFT' && draft.viewerRole === 'organizer'
    && typeof draft.id === 'string' && /^[A-Za-z0-9_-]{1,256}$/.test(draft.id)
    && draft.canonicalPath === '/events/' + draft.id
    && typeof draft.title === 'string' && Number.isSafeInteger(draft.revision)
    && Array.isArray(draft.allowedActions) && draft.allowedActions.includes('edit');
}
