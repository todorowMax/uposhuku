"use client";
import { loadDraft } from "@/lib/requests/draft";
import { createStore } from "@/lib/store";
import type { RequestDraft, PublishedRequest } from "@/lib/requests/types";

/** A result belongs to one explicit publication attempt, including across OAuth. */
export const draftAttemptStore = createStore<{ attemptId: string; result: "cancelled" | "failed" | "published" } | null>(null);
export const finishDraftAttempt = (result: "cancelled" | "failed" | "published", attemptId: string | null) => {
  if (attemptId && loadDraft()?.attemptId === attemptId) draftAttemptStore.set({ attemptId, result });
};

/** Only the in-flight request for the current imported attempt locks its editor. */
export const draftPublicationStore = createStore<string | null>(null);
export const publishDraftAttempt = async (
  draft: RequestDraft,
  attemptId: string | null,
  publish: (draft: RequestDraft) => Promise<PublishedRequest>,
): Promise<PublishedRequest> => {
  const saved = loadDraft();
  const tracked = Boolean(attemptId && saved?.imported && saved.attemptId === attemptId);
  if (tracked) draftPublicationStore.set(attemptId);
  try {
    return await publish(draft);
  } finally {
    if (tracked && draftPublicationStore.get() === attemptId) draftPublicationStore.set(null);
  }
};
