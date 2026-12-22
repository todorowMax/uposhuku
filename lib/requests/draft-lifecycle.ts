"use client";
import { isConfirmedDraft, loadDraft, sameDraftRevision, type ConfirmedDraft, type StoredDraft } from "@/lib/requests/draft";
import { createStore } from "@/lib/store";
import { FEE_OVERDUE_CODE } from "@/lib/fees/codes";
import { PHONE_REQUIRED_CODE } from "@/lib/phone/codes";
import { EVENTS } from "@/lib/telemetry/events";
import { trackDraftStage } from "@/lib/telemetry/track-draft-stage";
import { isDraftRecord } from "./draft-value";
import type { RequestDraft, PublishedRequest } from "@/lib/requests/types";

const GOOGLE_DRAFT_KEY = "vm:google-publish-draft";

/** OAuth returns to the same tab. Carry only the selected revision, separately from the shared editor. */
export const rememberGooglePublish = (saved: ConfirmedDraft): boolean => {
  try {
    window.sessionStorage.setItem(GOOGLE_DRAFT_KEY, saved.revision);
    return true;
  } catch { return false; }
};

export const resumeGooglePublish = (saved: StoredDraft | null): ConfirmedDraft | null => {
  const url = new URL(window.location.href);
  if (url.pathname !== "/" || url.searchParams.get("auth") !== "google") return null;
  url.searchParams.delete("auth");
  window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
  try {
    const revision = window.sessionStorage.getItem(GOOGLE_DRAFT_KEY);
    window.sessionStorage.removeItem(GOOGLE_DRAFT_KEY);
    return isConfirmedDraft(saved) && saved.revision === revision ? saved : null;
  } catch { return null; }
};

/** A result belongs to one explicit publication attempt, including across OAuth. */
export const draftAttemptStore = createStore<{ attemptId: string; result: "cancelled" | "failed" | "published" } | null>(null);
export const finishDraftAttempt = (result: "cancelled" | "failed" | "published", attemptId: string | null) => {
  if (attemptId && loadDraft()?.attemptId === attemptId) draftAttemptStore.set({ attemptId, result });
};

/** The in-flight request locks only the editor for its own attempt. */
export const draftPublicationStore = createStore<string | null>(null);
export const publishDraftAttempt = async (
  saved: ConfirmedDraft,
  publish: (draft: RequestDraft, sourceProof?: string) => Promise<PublishedRequest>,
): Promise<PublishedRequest> => {
  if (!sameDraftRevision(saved, loadDraft()) || draftPublicationStore.get() === saved.attemptId)
    throw new Error("Чернетка змінилася. Перевірте опис і умови запиту.");
  const { attemptId, sourceId } = saved;
  draftPublicationStore.set(attemptId);
  trackDraftStage(EVENTS.draftLinkPublishReached, sourceId);
  try {
    return await publish(saved.draft, saved.sourceProof);
  } catch (error) {
    const code = isDraftRecord(error) ? error.code : null;
    const reason = code === PHONE_REQUIRED_CODE ? "phone_required" : code === FEE_OVERDUE_CODE ? "fee_overdue" : "publish_error";
    trackDraftStage(EVENTS.draftLinkPublishFailed, sourceId, reason);
    throw error;
  } finally {
    if (draftPublicationStore.get() === attemptId) draftPublicationStore.set(null);
  }
};
