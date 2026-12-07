"use client";
import { loadDraft } from "@/lib/requests/draft";
import { createStore } from "@/lib/store";
import { FEE_OVERDUE_CODE } from "@/lib/fees/codes";
import { PHONE_REQUIRED_CODE } from "@/lib/phone/codes";
import { EVENTS } from "@/lib/telemetry/events";
import { trackDraftStage } from "@/lib/telemetry/track-draft-stage";
import { isDraftRecord } from "./draft-value";
import type { RequestDraft, PublishedRequest } from "@/lib/requests/types";

/** A result belongs to one explicit publication attempt, including across OAuth. */
export const draftAttemptStore = createStore<{ attemptId: string; result: "cancelled" | "failed" | "published" } | null>(null);
export const finishDraftAttempt = (result: "cancelled" | "failed" | "published", attemptId: string | null) => {
  if (attemptId && loadDraft()?.attemptId === attemptId) draftAttemptStore.set({ attemptId, result });
};

/** The in-flight request locks only the editor for its own attempt. */
export const draftPublicationStore = createStore<string | null>(null);
export const publishDraftAttempt = async (
  draft: RequestDraft,
  attemptId: string | null,
  publish: (draft: RequestDraft, sourceProof?: string) => Promise<PublishedRequest>,
): Promise<PublishedRequest> => {
  const saved = loadDraft();
  const tracked = Boolean(attemptId && saved?.pending && saved.attemptId === attemptId);
  if (tracked) {
    draftPublicationStore.set(attemptId);
    trackDraftStage(EVENTS.draftLinkPublishReached, saved?.sourceId);
  }
  try {
    return await publish(draft, tracked ? saved?.sourceProof : undefined);
  } catch (error) {
    const code = isDraftRecord(error) ? error.code : null;
    const reason = code === PHONE_REQUIRED_CODE ? "phone_required" : code === FEE_OVERDUE_CODE ? "fee_overdue" : "publish_error";
    if (tracked) trackDraftStage(EVENTS.draftLinkPublishFailed, saved?.sourceId, reason);
    throw error;
  } finally {
    if (tracked && draftPublicationStore.get() === attemptId) draftPublicationStore.set(null);
  }
};
