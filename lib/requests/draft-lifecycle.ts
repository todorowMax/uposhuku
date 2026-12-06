"use client";
import { loadDraft } from "@/lib/requests/draft";
import { createStore } from "@/lib/store";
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
  if (tracked) draftPublicationStore.set(attemptId);
  try {
    return await publish(draft, tracked ? saved?.sourceProof : undefined);
  } finally {
    if (tracked && draftPublicationStore.get() === attemptId) draftPublicationStore.set(null);
  }
};
