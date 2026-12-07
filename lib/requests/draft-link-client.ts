"use client";

import { createStore } from "@/lib/store";
import type { RequestDraft } from "@/lib/requests/types";
import { trackDraftStage } from "@/lib/telemetry/track-draft-stage";
import { EVENTS } from "@/lib/telemetry/events";

export type DraftLinkState =
  | { kind: "idle" | "loading" | "applied" }
  | { kind: "error"; retryable: boolean }
  | { kind: "incoming"; draft: RequestDraft; sourceId: string; sourceProof?: string };
export const draftLinkStore = createStore<DraftLinkState>({ kind: "idle" });

let run = 0;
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
  draftLinkStore.set({ kind: "loading" });
  const isCurrent = () => run === current && !abort.signal.aborted && active?.cleanup === undefined && window.location.pathname === "/draft-request";
  void import("./draft-link-resolve").then(async ({ resolveDraftLink }) => {
    if (!isCurrent()) return;
    const resolved = await resolveDraftLink(token, abort.signal);
    if (!isCurrent()) return;
    trackDraftStage(EVENTS.draftLinkLoaded, resolved.sourceId);
    draftLinkStore.set({ kind: "incoming", ...resolved });
  }).catch(() => {
    if (isCurrent()) draftLinkStore.set({ kind: "error", retryable: true });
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
