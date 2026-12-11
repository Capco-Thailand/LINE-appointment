import type { MenuItem } from './event-menu.ts';
import { isInvitationPath } from './return-to.ts';

const fieldNames = ['title', 'eventDateTime', 'restaurantName', 'activeMenu'] as const;
export type PublicationFields = Partial<Record<(typeof fieldNames)[number], string>>;

type EventFacts = {
  title: string;
  eventDateTime: string | null;
  locationName: string | null;
};

export type EventPreviewData = EventFacts & {
  revision: number;
  description: string | null;
  restaurantName: string | null;
  enableFoodOrdering: boolean;
  activeMenu: MenuItem[];
  fields: PublicationFields;
};

export type EventShareData = EventFacts & { invitationPath: string };

function nullableText(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}

function hasEventFacts(value: unknown): value is EventFacts {
  if (!value || typeof value !== 'object') return false;
  const facts = value as Partial<EventFacts>;
  return typeof facts.title === 'string' && nullableText(facts.locationName)
    && (facts.eventDateTime === null || (typeof facts.eventDateTime === 'string' && Number.isFinite(Date.parse(facts.eventDateTime))));
}

export function readPublicationFields(value: unknown): PublicationFields | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return;
  const fields = value as Record<string, unknown>;
  const result: PublicationFields = {};
  for (const field of fieldNames) {
    if (typeof fields[field] === 'string') result[field] = fields[field];
  }
  return result;
}

export function isEventPreview(value: unknown): value is EventPreviewData {
  if (!hasEventFacts(value)) return false;
  const preview = value as Partial<EventPreviewData>;
  return Number.isSafeInteger(preview.revision) && nullableText(preview.description)
    && nullableText(preview.restaurantName) && typeof preview.enableFoodOrdering === 'boolean'
    && Array.isArray(preview.activeMenu) && !!readPublicationFields(preview.fields);
}

export function isEventShare(value: unknown): value is EventShareData {
  return hasEventFacts(value) && isInvitationPath((value as Partial<EventShareData>).invitationPath);
}
