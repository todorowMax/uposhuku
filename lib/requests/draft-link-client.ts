"use client";

import { createStore } from "@/lib/store";
import { parseDraftValue } from "@/lib/requests/draft";
import type { RequestDraft } from "@/lib/requests/types";

export type DraftLinkState =
  | { kind: "idle" | "loading" | "applied" }
  | { kind: "error"; retryable: boolean }
  | { kind: "incoming"; draft: RequestDraft; touched: boolean };
export const draftLinkStore = createStore<DraftLinkState>({ kind: "idle" });

let run = 0;
let revision = 0;
export const noteDraftLinkInteraction = () => { revision++; };
let active: { token: string; abort: AbortController; cleanup?: ReturnType<typeof setTimeout> } | null = null;

/** Fragment is removed before the first network call and never enters storage. */
export const startDraftLink = (retryToken?: string) => {
  const token = retryToken ?? window.location.hash.slice(1);
  if (!token) {
    if (active?.cleanup) clearTimeout(active.cleanup);
    if (active) active.cleanup = undefined;
    return;
  }
  window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
  active?.abort.abort();
  const current = ++run;
  if (!/^[A-Za-z0-9_-]{32}$/.test(token)) {
    draftLinkStore.set({ kind: "error", retryable: false });
    active = null;
    return;
  }
  const abort = new AbortController();
  active = { token, abort };
  const startedAt = revision;
  draftLinkStore.set({ kind: "loading" });
  void fetch("/api/request-draft-links/resolve", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ token }), cache: "no-store", signal: abort.signal,
  }).then(async (response) => {
    if (!response.ok) throw new Error("resolve failed");
    const body: unknown = await response.json();
    const validExpiry = typeof body === "object" && body !== null && "expiresAt" in body && typeof body.expiresAt === "number" && Number.isFinite(body.expiresAt) && body.expiresAt > Date.now();
    const draft = validExpiry && "draft" in body ? parseDraftValue(body.draft) : null;
    if (!draft || draft.files.length || draft.channelOptIn !== false) throw new Error("invalid draft");
    if (run === current && !abort.signal.aborted && window.location.pathname === "/draft-request") draftLinkStore.set({ kind: "incoming", draft, touched: revision !== startedAt });
  }).catch(() => {
    if (run === current && !abort.signal.aborted) draftLinkStore.set({ kind: "error", retryable: true });
  });
};

export const retryDraftLink = () => { if (active) startDraftLink(active.token); };
export const discardDraftLink = () => {
  active?.abort.abort();
  active = null;
  run++;
  draftLinkStore.set({ kind: "idle" });
};

/** Delay cleanup to let React Strict Mode remount the same entry without losing the request. */
export const stopDraftLink = () => {
  if (!active) return;
  const old = active;
  old.cleanup = setTimeout(() => {
    if (active !== old) return;
    old.abort.abort();
    active = null;
    run++;
    if (draftLinkStore.get().kind !== "applied") draftLinkStore.set({ kind: "idle" });
  }, 0);
};
