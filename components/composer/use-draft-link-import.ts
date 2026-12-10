"use client";

import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type Dispatch, type RefObject, type SetStateAction } from "react";
import { EMPTY_PARAMS, type RequestParamsValue } from "@/components/composer/request-params";
import type { useRequestTags } from "@/components/composer/use-request-tags";
import type { useRequestFiles } from "@/components/composer/use-request-files";
import { authFlowStore, composingStore, showRequestsListStore } from "@/lib/auth/client";
import {
  DRAFT_STORAGE_KEY, deleteStoredDraft, migrateDraftStorage, openStoredDraft, readDraftStorage, sameDraftRevision, writeDraft,
  type DraftSnapshot, type StoredDraft,
} from "@/lib/requests/draft";
import { discardDraftLink, draftLinkStore, type DraftLinkState } from "@/lib/requests/draft-link-client";
import { draftAttemptStore, draftPublicationStore } from "@/lib/requests/draft-lifecycle";
import { draftWithCurrentDeadline } from "@/lib/requests/draft-link-merge";
import { initialTagState } from "@/lib/requests/edit-draft";
import type { RequestDraft } from "@/lib/requests/types";
import { useStore } from "@/lib/store";
import * as tagEngine from "@/lib/tags/engine";
import { trackDraftStage } from "@/lib/telemetry/track-draft-stage";
import { EVENTS } from "@/lib/telemetry/events";

type Phase = "closed" | "wide" | "opening" | "open" | "closing";
export type DraftIssue = "busy" | "files" | "storage" | "limit" | "stale";
type Incoming = Extract<DraftLinkState, { kind: "incoming" }>;
type Storage = ReturnType<typeof readDraftStorage>;

export const otherComposerLayer = () => document.querySelector(
  ':is([data-slot="popover-content"], [data-slot="dropdown-menu-content"], [role="dialog"]):not([data-state="closed"]):not([data-draft-library])',
);

export const useDraftLinkImport = ({ text, setText, params, setParams, tags, files, selected, inputRef, setInputPhase, setNarrowing, clearPhaseTimer }: {
  text: string; setText: Dispatch<SetStateAction<string>>; params: RequestParamsValue; setParams: Dispatch<SetStateAction<RequestParamsValue>>;
  tags: ReturnType<typeof useRequestTags>; files: ReturnType<typeof useRequestFiles>; selected: string[];
  clearPhaseTimer: () => void; inputRef: RefObject<HTMLTextAreaElement | null>; setInputPhase: Dispatch<SetStateAction<Phase>>; setNarrowing: Dispatch<SetStateAction<boolean>>;
}) => {
  const [paramsVersion, setParamsVersion] = useState(0);
  const [drafts, setDrafts] = useState<StoredDraft[]>([]);
  const [editorId, setEditorId] = useState<string | null>(null);
  const [fromLink, setFromLink] = useState(false);
  const [issue, setIssue] = useState<DraftIssue | null>(null);
  const [stale, setStale] = useState(false);
  const [expiredDate, setExpiredDate] = useState<string | null>(null);
  const [storedWithFiles, setStoredWithFiles] = useState<RequestDraft | null>(null);
  const attempt = useStore(draftAttemptStore);
  const link = useStore(draftLinkStore);
  const basis = useRef<StoredDraft | null>(null);
  const restored = useRef(false);
  const editorApplied = useRef(false);
  const skipSave = useRef(false);
  const lastSnapshot = useRef<string | null>(null);
  const savedSnapshot = useRef<string | null>(null);

  const draft: RequestDraft = {
    text, tags: selected.map((id) => ({ id, label: tagEngine.tagLabel(id) })), files: files.files.map(({ id }) => ({ id })),
    budget: params.budget, deadline: params.deadline, deadlineDate: params.deadlineDate, cityId: params.cityId, channelOptIn: params.channel,
  };
  const editorOccupied = Boolean(text || tags.dirty || selected.length || files.items.length ||
    params.budget !== null || params.deadline !== null || params.deadlineDate !== null || params.cityId !== null ||
    params.remote || params.channel !== EMPTY_PARAMS.channel);
  const live: DraftSnapshot | null = editorOccupied || fromLink ? { draft, fromLink, remote: params.remote } : null;
  const snapshot = JSON.stringify(live);

  const openForm = () => {
    clearPhaseTimer();
    setInputPhase("open");
    setNarrowing(false);
    composingStore.set(true);
    showRequestsListStore.set(false);
  };

  const adopt = (state: Storage, showEditor: boolean) => {
    basis.current = state.current;
    setDrafts(state.drafts);
    if (!showEditor) return;
    setEditorId(state.current?.id ?? null);
    setFromLink(Boolean(state.current?.fromLink));
  };

  const apply = (entry: StoredDraft) => {
    const { draft, expired } = draftWithCurrentDeadline(entry.draft, new Date());
    editorApplied.current = true;
    skipSave.current = !expired;
    setExpiredDate(expired);
    setText(draft.text);
    tags.restore(initialTagState(tagEngine.detectTagMentions(draft.text).map((tag) => tag.tagId), draft.tags));
    setParams({ budget: draft.budget ?? null, deadline: draft.deadline ?? null, deadlineDate: draft.deadlineDate ?? null,
      cityId: draft.cityId ?? null, remote: entry.remote === true, channel: draft.channelOptIn ?? true });
    setParamsVersion((version) => version + 1);
    openForm();
  };

  const showError = (reason: DraftIssue) => {
    if (reason === "stale") {
      setDrafts(readDraftStorage().drafts);
      setStale(true);
    }
    setIssue(reason);
  };

  const switchBlock = (): DraftIssue | null => {
    if (files.items.length || files.busy || basis.current?.draft.files.length) return "files";
    if (basis.current?.pending || authFlowStore.get() || draftPublicationStore.get() || otherComposerLayer() ||
      (inputRef.current && inputRef.current.value !== text)) return "busy";
    return null;
  };

  const switchDraft = (choice: Parameters<typeof openStoredDraft>[2]) => {
    const blocked = switchBlock();
    if (blocked) { showError(blocked); return false; }
    const before = basis.current;
    const result = openStoredDraft(before, live, choice);
    if ("error" in result) { showError(result.error); return false; }
    const next = result.state.current;
    adopt(result.state, true);
    setIssue(null);
    if (next && (!editorApplied.current || before?.id !== next.id)) {
      draftAttemptStore.set(null);
      apply(next);
    }
    else openForm();
    return true;
  };

  const resolveIncoming = (incoming: Incoming) => {
    const source = { draft: incoming.draft, fromLink: true };
    const { draft: normalized, expired } = draftWithCurrentDeadline(incoming.draft, new Date());
    if (!switchDraft({ sourceId: incoming.sourceId, sourceProof: incoming.sourceProof, source, normalized: { ...source, draft: normalized } })) return;
    if (expired && !basis.current?.draft.deadlineDate) setExpiredDate(expired);
    discardDraftLink();
    draftLinkStore.set({ kind: "applied" });
    trackDraftStage(EVENTS.draftLinkApplied, incoming.sourceId);
  };

  const restore = useEffectEvent(() => {
    if (restored.current) return;
    restored.current = true;
    const state = migrateDraftStorage();
    const saved = state.current;
    adopt(state, false);
    if (saved?.pending) return;
    if (saved?.draft.files.length) { setStoredWithFiles(saved.draft); return; }
    if (saved && !editorOccupied) {
      adopt(state, true);
      apply(saved);
    }
    if (state.kind !== "ready") setIssue("storage");
  });

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => { if (!cancelled) restore(); });
    const onStorage = (event: StorageEvent) => {
      if (event.key !== DRAFT_STORAGE_KEY && event.key !== null) return;
      const state = readDraftStorage();
      setDrafts(state.drafts);
      if (state.kind !== "ready") setIssue("storage");
      else if (!sameDraftRevision(basis.current, state.current)) {
        setStale(true);
        setIssue("stale");
      }
    };
    window.addEventListener("storage", onStorage);
    return () => { cancelled = true; window.removeEventListener("storage", onStorage); };
  }, []);

  const onIncoming = useEffectEvent(resolveIncoming);
  useEffect(() => {
    if (link.kind !== "incoming") return;
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled && draftLinkStore.get() === link) onIncoming(link);
    });
    return () => { cancelled = true; };
  }, [link]);

  const settleAttempt = useEffectEvent(() => {
    const saved = basis.current;
    if (!saved?.pending || !attempt || attempt.attemptId !== saved.attemptId || attempt.result === "published") return;
    const draft = editorApplied.current && live ? live.draft : saved.draft;
    const result = writeDraft(draft, saved);
    if ("error" in result) { showError(result.error); return; }
    const entry = result.state.current;
    adopt(result.state, editorApplied.current);
    if (!entry || editorApplied.current) return;
    if (entry.draft.files.length) setStoredWithFiles(entry.draft);
    else { adopt(result.state, true); apply(entry); }
  });

  useEffect(() => {
    if (!attempt) return;
    let cancelled = false;
    queueMicrotask(() => { if (!cancelled) settleAttempt(); });
    return () => { cancelled = true; };
  }, [attempt]);

  useLayoutEffect(() => {
    if (!restored.current) return;
    if (skipSave.current) { skipSave.current = false; lastSnapshot.current = snapshot; savedSnapshot.current = snapshot; return; }
    if (lastSnapshot.current === snapshot) return;
    lastSnapshot.current = snapshot;
    if (basis.current?.pending || authFlowStore.get() || (!live && !editorApplied.current)) return;
    const result = writeDraft(live?.draft ?? null, basis.current, { meta: live ?? undefined, fork: Boolean(basis.current && !editorApplied.current) });
    if ("state" in result) {
      basis.current = result.state.current;
      editorApplied.current = true;
      savedSnapshot.current = snapshot;
      queueMicrotask(() => {
        if (!sameDraftRevision(basis.current, result.state.current)) return;
        adopt(result.state, true);
        setStale(false);
        if (draftLinkStore.get().kind !== "incoming") setIssue(null);
      });
    } else queueMicrotask(() => { if (lastSnapshot.current === snapshot) showError(result.error); });
  });

  const preparePublish = () => {
    if (!restored.current || basis.current?.pending || authFlowStore.get()) return null;
    const result = writeDraft({ ...draft, text: text.trim() }, basis.current, {
      pending: true, meta: { attemptId: crypto.randomUUID(), fromLink, remote: params.remote },
      fork: Boolean(basis.current && !editorApplied.current),
    });
    if ("error" in result) { showError(result.error); return null; }
    editorApplied.current = true;
    adopt(result.state, true);
    setIssue(null);
    setStale(false);
    draftAttemptStore.set(null);
    trackDraftStage(EVENTS.draftLinkSubmitStarted, result.state.current?.sourceId);
    return result.state.current?.draft ?? null;
  };

  const afterPublish = () => {
    editorApplied.current = false;
    skipSave.current = true;
    const state = readDraftStorage();
    adopt(state, true);
    setStale(false);
    setIssue(state.current?.pending || state.kind !== "ready" ? "storage" : null);
    setExpiredDate(null);
    setStoredWithFiles(null);
  };

  const retry = () => {
    const current = draftLinkStore.get();
    if (current.kind === "incoming") resolveIncoming(current);
  };

  const recover = () => {
    const state = readDraftStorage();
    if (state.kind !== "ready") { showError("storage"); return; }
    const blocked = switchBlock();
    if (blocked || state.current?.pending) { showError(blocked ?? "busy"); return; }
    if (live && (!state.current || state.current.draft.files.length || snapshot !== savedSnapshot.current)) {
      const result = writeDraft(live.draft, state.current, { meta: live, fork: true });
      if ("error" in result) { showError(result.error); return; }
      editorApplied.current = true;
      adopt(result.state, true);
      savedSnapshot.current = snapshot;
    } else {
      adopt(state, true);
      if (state.current?.draft.files.length) setStoredWithFiles(state.current.draft);
      else if (state.current) apply(state.current);
    }
    setIssue(null);
    setStale(false);
  };

  const deleteDraft = (entry: StoredDraft) => {
    if (authFlowStore.get() || draftPublicationStore.get() || files.busy || files.items.length ||
      ["loading", "incoming"].includes(draftLinkStore.get().kind) || otherComposerLayer()) return false;
    const editing = entry.id === editorId;
    const saved = basis.current;
    if (editing && (stale || !editorApplied.current || !sameDraftRevision(entry, saved) ||
      savedSnapshot.current !== snapshot || (inputRef.current && inputRef.current.value !== text))) return false;
    const result = deleteStoredDraft(entry, editing ? saved : null);
    if ("error" in result) {
      // Refresh the list without adopting another tab's editor state or hiding the local error.
      const state = readDraftStorage();
      if (state.kind === "ready") setDrafts(state.drafts);
      if (state.kind === "ready" && !sameDraftRevision(basis.current, state.current)) showError("stale");
      return false;
    }
    setDrafts(result.state.drafts);
    if (editing) {
      basis.current = null;
      editorApplied.current = false;
      skipSave.current = true;
      setEditorId(null);
      setFromLink(false);
      setExpiredDate(null);
      setIssue(null);
      setText("");
      setParams(EMPTY_PARAMS);
      tags.reset();
      setParamsVersion((version) => version + 1);
    }
    return true;
  };

  return {
    link, fromLink, issue, stale, expiredDate, storedWithFiles, attempt, paramsVersion, drafts, editorId, deleteDraft,
    selectDraft: (id: string) => {
      const selected = switchDraft({ id });
      if (selected) discardDraftLink();
      return selected;
    },
    preparePublish, afterPublish, retry, recover, dismiss: () => {
      discardDraftLink();
      if (issue === "busy" || issue === "files") setIssue(null);
    },
  };
};
