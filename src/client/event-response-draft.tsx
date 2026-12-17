import { useRef, useState } from 'react';
import { Outlet, useOutletContext, useParams } from 'react-router';
import type { OwnResponseView } from '../shared/event-response.ts';
import type { EventSnapshot } from './event-time.ts';
import type { RsvpStatus } from '../shared/my-events.ts';
import type { FoodEdit } from './event-rsvp-food.tsx';

export type ResponseFields = { status: RsvpStatus | null; count: string };

function useResponseDraftState() {
  const [draftEdits, setDraftEdits] = useState<Partial<ResponseFields>>({});
  const [foodEdits, setFoodEdits] = useState(new Map<string, FoodEdit>());
  const pendingSaves = useRef(0);
  const reconcileSavedResponse = useRef<((view: OwnResponseView, snapshot: EventSnapshot) => Promise<void>) | null>(null);
  return { draftEdits, setDraftEdits, foodEdits, setFoodEdits, pendingSaves, reconcileSavedResponse };
}

function ResponseDraftScope() {
  const draft = useResponseDraftState();
  return <Outlet context={draft} />;
}

export function EventResponseDraftRoute() {
  const { segment } = useParams();
  return <ResponseDraftScope key={segment} />;
}

export function useEventResponseDraft() {
  return useOutletContext<ReturnType<typeof useResponseDraftState>>();
}
