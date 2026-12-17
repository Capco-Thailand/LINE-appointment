import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Outlet, useOutletContext, useParams } from 'react-router';
import type { OwnResponseView } from '../shared/event-response.ts';
import type { EventSnapshot } from './event-time.ts';
import type { RsvpStatus } from '../shared/my-events.ts';
import type { FoodEdit } from './event-rsvp-food.tsx';

export type ResponseFields = { status: RsvpStatus | null; additionalGuests: string };

export type ResponseSaveFeedback = {
  message: string;
  error?: boolean;
  reload?: boolean;
  confirmedSave?: true;
};

type ResponseDraft = {
  editing: boolean;
  fields: Partial<ResponseFields>;
  food: Map<string, FoodEdit>;
};

function useResponseDraftState(refreshSession: () => void) {
  const [draft, setDraft] = useState<ResponseDraft>({ editing: false, fields: {}, food: new Map() });
  const saving = useRef(false);
  const [savePending, setSavePending] = useState(false);
  const [closedByServer, setClosedByServer] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const active = useRef(false);
  const [recoveryFeedback, setRecoveryFeedback] = useState<ResponseSaveFeedback | null>(null);
  const [detachedSaveFeedback, setDetachedSaveFeedback] = useState<ResponseSaveFeedback | null>(null);
  const reconcileSavedResponse = useRef<((view: OwnResponseView, snapshot: EventSnapshot) => Promise<boolean>) | null>(null);

  useLayoutEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  function recoverSaveAccess(status: 401 | 404) {
    if (!active.current) return;
    if (status === 401) refreshSession();
    else setUnavailable(true);
  }

  function beginSave() {
    if (saving.current) return false;
    saving.current = true;
    setSavePending(true);
    return true;
  }

  function endSave() {
    saving.current = false;
    setSavePending(false);
  }

  return {
    draft, setDraft, saving, savePending, beginSave, endSave,
    reconcileSavedResponse, detachedSaveFeedback, setDetachedSaveFeedback, recoveryFeedback, setRecoveryFeedback,
    closedByServer, setClosedByServer, unavailable, recoverSaveAccess,
  };
}

type ScopeProps = { refreshSession: () => void; unavailable: ReactNode };

function ResponseDraftScope({ refreshSession, unavailable }: ScopeProps) {
  const draft = useResponseDraftState(refreshSession);
  return draft.unavailable ? unavailable : <Outlet context={draft} />;
}

export function EventResponseDraftRoute({ csrfToken, ...scope }: ScopeProps & { csrfToken: string }) {
  const { segment } = useParams();
  return <ResponseDraftScope key={segment + ':' + csrfToken} {...scope} />;
}

export function useEventResponseDraft() {
  return useOutletContext<ReturnType<typeof useResponseDraftState>>();
}
