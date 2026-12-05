"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type Dispatch, type RefObject, type SetStateAction } from "react";
import { EMPTY_PARAMS, type RequestParamsValue } from "@/components/composer/request-params";
import type { useRequestTags } from "@/components/composer/use-request-tags";
import type { useRequestFiles } from "@/components/composer/use-request-files";
import { authFlowStore, composingStore, showRequestsListStore } from "@/lib/auth/client";
import { loadDraft, readDraftStorage, saveDraft, swapDrafts, type DraftSnapshot } from "@/lib/requests/draft";
import { draftLinkStore, discardDraftLink, type DraftLinkState } from "@/lib/requests/draft-link-client";
import { draftAttemptStore, draftPublicationStore } from "@/lib/requests/draft-lifecycle";
import { draftWithCurrentDeadline, planDraftLinkMerge, sameDraftSnapshot } from "@/lib/requests/draft-link-merge";
import { initialTagState } from "@/lib/requests/edit-draft";
import type { RequestDraft } from "@/lib/requests/types";
import { useStore } from "@/lib/store";
import * as tagEngine from "@/lib/tags/engine";

type Phase = "closed" | "wide" | "opening" | "open" | "closing";
export type DraftLinkConflict = "replace" | "busy" | "files" | "storage" | "copies";
type Incoming = Extract<DraftLinkState, { kind: "incoming" }>;

const openOverlay = () => document.querySelector('[data-slot="popover-content"], [data-slot="sheet-content"], [role="dialog"]');
const expiredDateNotice = (expired: string | null) => expired ? `Дата ${expired} вже минула. Оберіть новий термін.` : null;
const wasFromLink = (saved: NonNullable<ReturnType<typeof loadDraft>>) => saved.fromLink ?? saved.imported ?? false;
const finishIncoming = () => { discardDraftLink(); draftLinkStore.set({ kind: "applied" }); };

export const useDraftLinkImport = ({ text, setText, params, setParams, tags, files, selected, inputRef, setInputPhase, setNarrowing, clearPhaseTimer }: {
  text: string; setText: Dispatch<SetStateAction<string>>; params: RequestParamsValue; setParams: Dispatch<SetStateAction<RequestParamsValue>>;
  tags: ReturnType<typeof useRequestTags>; files: ReturnType<typeof useRequestFiles>; selected: string[];
  clearPhaseTimer: () => void; inputRef: RefObject<HTMLTextAreaElement | null>; setInputPhase: Dispatch<SetStateAction<Phase>>; setNarrowing: Dispatch<SetStateAction<boolean>>;
}) => {
  const [paramsVersion, setParamsVersion] = useState(0);
  const [imported, setImported] = useState(false);
  const [fromLink, setFromLink] = useState(false);
  const [storageFailed, setStorageFailed] = useState(false);
  const [swapFailed, setSwapFailed] = useState(false);
  const [restoreFailure, setRestoreFailure] = useState<DraftLinkConflict | null>(null);
  const [storedWithFiles, setStoredWithFiles] = useState<RequestDraft | null>(null);
  const [hasPrevious, setHasPrevious] = useState(false);
  const attempt = useStore(draftAttemptStore);
  const [dateNotice, setDateNotice] = useState<string | null>(null);
  const [conflict, setConflict] = useState<DraftLinkConflict | null>(null);
  const link = useStore(draftLinkStore);
  const restored = useRef(false);
  const focusAfterAction = useRef(false);
  const restoreTags = tags.restore;

  const hasContent = useCallback(() => Boolean(text) || tags.dirty || selected.length > 0 ||
    params.budget !== null || params.deadline !== null || params.deadlineDate !== null || params.cityId !== null ||
    params.remote || params.channel !== EMPTY_PARAMS.channel, [text, tags.dirty, selected.length, params]);
  const liveDraft = useCallback((): DraftSnapshot => ({
    draft: { text, tags: selected.map((id) => ({ id, label: tagEngine.tagLabel(id) })), files: files.files.map(({ id }) => ({ id })),
      budget: params.budget, deadline: params.deadline, deadlineDate: params.deadlineDate, cityId: params.cityId, channelOptIn: params.channel },
    fromLink, remote: params.remote,
  }), [text, selected, files.files, params, fromLink]);

  const blockForState = useCallback((saved: ReturnType<typeof loadDraft>): DraftLinkConflict | null => {
    if (files.items.length > 0 || files.busy || saved?.draft.files.length) return "files";
    if (saved?.pending || authFlowStore.get() || draftPublicationStore.get()) return "busy";
    return null;
  }, [files.items.length, files.busy]);
  const blockForEditor = useCallback((): DraftLinkConflict | null => {
    if (openOverlay() || (inputRef.current && inputRef.current.value !== text)) return "busy";
    return null;
  }, [inputRef, text]);
  const blocked = useCallback((saved: ReturnType<typeof loadDraft>) => blockForState(saved) ?? blockForEditor(), [blockForState, blockForEditor]);

  const openForm = useCallback(() => {
    clearPhaseTimer();
    setInputPhase("open");
    setNarrowing(false);
    composingStore.set(true);
    showRequestsListStore.set(false);
  }, [clearPhaseTimer, setInputPhase, setNarrowing]);

  const applyDraft = useCallback((value: DraftSnapshot) => {
    const { draft, expired } = draftWithCurrentDeadline(value.draft, new Date());
    setDateNotice(expiredDateNotice(expired));
    setText(draft.text);
    restoreTags(initialTagState(tagEngine.detectTagMentions(draft.text).map((tag) => tag.tagId), draft.tags));
    setParams({ budget: draft.budget ?? null, deadline: draft.deadline ?? null, deadlineDate: draft.deadlineDate ?? null,
      cityId: draft.cityId ?? null, remote: value.remote === true, channel: draft.channelOptIn ?? true });
    setParamsVersion((version) => version + 1);
    openForm();
    setImported(true);
    setFromLink(value.fromLink === true);
  }, [openForm, restoreTags, setParams, setText]);

  // A separately occupied editor and a different stored copy must not be collapsed into one backup.
  const getCurrent = useCallback((saved: ReturnType<typeof loadDraft>) => {
    if (hasContent()) return liveDraft();
    return saved ? { draft: saved.draft, remote: saved.remote, fromLink: wasFromLink(saved) } : null;
  }, [hasContent, liveDraft]);
  const hasSeparateSaved = useCallback((saved: ReturnType<typeof loadDraft>) =>
    !imported && Boolean(saved && hasContent() && !sameDraftSnapshot(saved, liveDraft())), [imported, hasContent, liveDraft]);

  const resolveIncoming = useCallback((incoming: Incoming, replace: boolean) => {
    const state = readDraftStorage();
    const current = getCurrent(state.current);
    const reason = blocked(state.current);
    if (reason) { setConflict(reason); return; }
    if (state.kind === "invalid" || (state.kind === "unavailable" && (current || replace || incoming.touched))) {
      setConflict("storage"); return;
    }
    if (hasSeparateSaved(state.current)) { setConflict("copies"); return; }
    const next = { draft: incoming.draft, fromLink: true };
    const { draft, expired } = draftWithCurrentDeadline(next.draft, new Date());
    const normalized = { ...next, draft };
    const previous = state.kind === "ready" ? state.previous : null;
    const plan = planDraftLinkMerge({ current, previous, incoming: next, normalized, editorOccupied: hasContent(), touched: incoming.touched, replace });
    if (plan === "copies" || plan === "replace") { setConflict(plan); return; }
    if (plan === "swap") {
      if (!swapDrafts(normalized, current)) { setSwapFailed(true); return; }
      setHasPrevious(Boolean(current));
    }
    if (plan === "acknowledge") {
      // Do not reinitialise tags, inputs or their focus on an identical repeat.
      openForm();
      setImported(true);
      setFromLink(true);
      if (expired) setDateNotice(expiredDateNotice(expired));
    } else applyDraft(next);
    if (replace) focusAfterAction.current = true;
    setSwapFailed(false);
    setRestoreFailure(null);
    setConflict(null);
    finishIncoming();
  }, [applyDraft, blocked, getCurrent, hasContent, hasSeparateSaved, openForm]);

  const getRestoreBlock = (state: ReturnType<typeof readDraftStorage>): DraftLinkConflict | null => {
    if (state.kind !== "ready" || !state.previous) return "storage";
    return blockForState(state.current) ?? (hasSeparateSaved(state.current) ? "copies" : null);
  };
  // During render the textarea can still hold the previous commit. Check the DOM only when acting.
  const restoreBlock = hasPrevious ? getRestoreBlock(readDraftStorage()) : null;
  const restorePrevious = () => {
    const state = readDraftStorage();
    const reason = getRestoreBlock(state) ?? blockForEditor();
    if (state.kind !== "ready" || !state.previous || reason) { setRestoreFailure(reason ?? "storage"); return; }
    const current = getCurrent(state.current);
    if (!swapDrafts(state.previous, current)) { setSwapFailed(true); return; }
    focusAfterAction.current = true;
    setHasPrevious(Boolean(current));
    setSwapFailed(false);
    setRestoreFailure(null);
    setConflict(null);
    discardDraftLink();
    applyDraft(state.previous);
  };
  const acceptIncoming = () => {
    const incoming = draftLinkStore.get();
    if (incoming.kind === "incoming") resolveIncoming(incoming, true);
  };
  useLayoutEffect(() => {
    if (!focusAfterAction.current || !inputRef.current || inputRef.current.closest("form")?.hidden) return;
    focusAfterAction.current = false;
    inputRef.current.focus({ preventScroll: true });
  });
  const dismiss = () => {
    discardDraftLink();
    setConflict(null);
    setSwapFailed(false);
    setRestoreFailure(null);
    if (!authFlowStore.get()) inputRef.current?.focus();
  };

  const importHandlers = useRef({ blocked, hasContent, applyDraft, resolveIncoming });
  useLayoutEffect(() => { importHandlers.current = { blocked, hasContent, applyDraft, resolveIncoming }; }, [blocked, hasContent, applyDraft, resolveIncoming]);

  // Let Strict Mode cancel the first scheduled restore before it mutates the form.
  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled || restored.current) return;
      restored.current = true;
      const state = readDraftStorage();
      const saved = state.current;
      if (state.kind === "ready" && state.previous) setHasPrevious(true);
      if (saved && !saved.pending && saved.draft.files.length > 0) setStoredWithFiles(saved.draft);
      else if (saved && !importHandlers.current.blocked(saved) && !importHandlers.current.hasContent()) {
        importHandlers.current.applyDraft({ ...saved, fromLink: wasFromLink(saved) });
      }
    });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (link.kind !== "incoming") return;
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled && draftLinkStore.get() === link) importHandlers.current.resolveIncoming(link, false);
    });
    return () => { cancelled = true; };
  }, [link]);

  // Keep the explicit publication intent until its owner signals cancellation or failure.
  useEffect(() => {
    const saved = loadDraft();
    const finished = attempt && saved?.attemptId === attempt.attemptId && (attempt.result === "cancelled" || attempt.result === "failed");
    if (!imported || (saved?.pending && !finished)) return;
    const { draft, ...meta } = liveDraft();
    const failed = !saveDraft(draft, false, { ...meta, imported: true });
    queueMicrotask(() => setStorageFailed(failed));
  }, [imported, liveDraft, attempt]);

  // OAuth reload loses React state. Restore this draft only after its own attempt ends.
  useEffect(() => {
    if (!attempt || attempt.result === "published") return;
    const saved = loadDraft();
    if (!saved?.pending || !saved.imported || saved.attemptId !== attempt.attemptId || imported) return;
    queueMicrotask(() => {
      const current = loadDraft();
      if (!current?.pending || current.attemptId !== attempt.attemptId) return;
      const { draft, remote } = current;
      const meta = { imported: true, remote, fromLink: wasFromLink(current) };
      if (draft.files.length) {
        saveDraft(draft, false, meta);
        setStoredWithFiles(draft);
        return;
      }
      if (importHandlers.current.hasContent() || files.items.length) return;
      saveDraft(draft, false, meta);
      importHandlers.current.applyDraft({ draft, ...meta });
    });
  }, [attempt, imported, files.items.length]);

  return { link, conflict, imported, setImported, fromLink: imported && fromLink, storageFailed, setStorageFailed,
    dateNotice, storedWithFiles, attempt, paramsVersion, acceptIncoming, restorePrevious, dismiss, hasPrevious, restoreBlock, restoreFailure, swapFailed };
};
