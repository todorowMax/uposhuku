"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type Dispatch, type RefObject, type SetStateAction } from "react";
import { EMPTY_PARAMS, type RequestParamsValue } from "@/components/composer/request-params";
import type { useRequestTags } from "@/components/composer/use-request-tags";
import type { useRequestFiles } from "@/components/composer/use-request-files";
import { authFlowStore, composingStore, showRequestsListStore } from "@/lib/auth/client";
import { loadDraft, hasStoredDraft, saveDraft } from "@/lib/requests/draft";
import { draftLinkStore, discardDraftLink } from "@/lib/requests/draft-link-client";
import { draftAttemptStore } from "@/lib/requests/draft-lifecycle";
import { initialTagState } from "@/lib/requests/edit-draft";
import { daysUntil } from "@/lib/requests/deadline-date";
import type { RequestDraft } from "@/lib/requests/types";
import { useStore } from "@/lib/store";
import * as tagEngine from "@/lib/tags/engine";

type Phase = "closed" | "wide" | "opening" | "open" | "closing";
export const useDraftLinkImport = ({ text, setText, params, setParams, tags, files, selected, inputRef, setInputPhase, setNarrowing, clearPhaseTimer }: {
  text: string; setText: Dispatch<SetStateAction<string>>; params: RequestParamsValue; setParams: Dispatch<SetStateAction<RequestParamsValue>>;
  tags: ReturnType<typeof useRequestTags>; files: ReturnType<typeof useRequestFiles>; selected: string[];
  clearPhaseTimer: () => void; inputRef: RefObject<HTMLTextAreaElement | null>; setInputPhase: Dispatch<SetStateAction<Phase>>; setNarrowing: Dispatch<SetStateAction<boolean>>;
}) => {
  const [paramsVersion, setParamsVersion] = useState(0);
  const [imported, setImported] = useState(false);
  const [storageFailed, setStorageFailed] = useState(false);
  const [storedWithFiles, setStoredWithFiles] = useState<RequestDraft | null>(null);
  const attempt = useStore(draftAttemptStore);
  const [dateNotice, setDateNotice] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const link = useStore(draftLinkStore);
  const restored = useRef(false);
  const restoreTags = tags.restore;
  const isDirty = useCallback(() => text.trim() !== "" || Boolean(inputRef.current?.value.trim()) || tags.dirty || selected.length > 0 ||
    files.items.length > 0 || files.busy || params.budget !== null || params.deadline !== null || params.deadlineDate !== null ||
    params.cityId !== null || params.remote || params.channel !== EMPTY_PARAMS.channel || Boolean(authFlowStore.get()) ||
    Boolean(document.querySelector('[data-slot="popover-content"], [data-slot="sheet-content"], [role="dialog"]')),
    [text, tags.dirty, selected.length, files.items.length, files.busy, params, inputRef]);

  const applyDraft = useCallback((value: RequestDraft, persist: boolean) => {
    const expired = value.deadlineDate && (daysUntil(value.deadlineDate, new Date()) ?? -1) < 0 ? value.deadlineDate : null;
    const draft = expired ? { ...value, deadlineDate: null, deadline: null } : value;
    setDateNotice(expired ? `Дата ${expired} вже минула. Оберіть новий термін.` : null);
    setText(draft.text);
    restoreTags(initialTagState(tagEngine.detectTagMentions(draft.text).map((tag) => tag.tagId), draft.tags));
    setParams({ budget: draft.budget ?? null, deadline: draft.deadline ?? null, deadlineDate: draft.deadlineDate ?? null,
      cityId: draft.cityId ?? null, remote: false, channel: draft.channelOptIn ?? true });
    setParamsVersion((version) => version + 1);
    clearPhaseTimer();
    setInputPhase("open");
    setNarrowing(false);
    composingStore.set(true);
    showRequestsListStore.set(false);
    setImported(true);
    if (persist) setStorageFailed(!saveDraft(draft, false, { imported: true }));
  }, [clearPhaseTimer, restoreTags, setInputPhase, setNarrowing, setParams, setText]);

  const acceptIncoming = useCallback(() => {
    const incoming = draftLinkStore.get();
    if (incoming.kind !== "incoming") return;
    if (isDirty() || hasStoredDraft()) { setConflict(true); return; }
    applyDraft(incoming.draft, true);
    setConflict(false);
    discardDraftLink();
    draftLinkStore.set({ kind: "applied" });
  }, [isDirty, applyDraft]);

  const importHandlers = useRef({ isDirty, applyDraft, acceptIncoming });
  useLayoutEffect(() => { importHandlers.current = { isDirty, applyDraft, acceptIncoming }; }, [isDirty, applyDraft, acceptIncoming]);

  // Let Strict Mode cancel the first scheduled restore before it mutates the form.
  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled || restored.current) return;
      restored.current = true;
      const saved = loadDraft();
      if (saved && !saved.pending && saved.draft.files.length > 0) setStoredWithFiles(saved.draft);
      else if (saved && !saved.pending && !importHandlers.current.isDirty()) importHandlers.current.applyDraft(saved.draft, false);
    });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (link.kind !== "incoming") return;
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      if (link.touched) setConflict(true);
      else importHandlers.current.acceptIncoming();
    });
    return () => { cancelled = true; };
  }, [link]);

  // Keep the explicit publication intent until its owner signals cancellation or failure.
  useEffect(() => {
    const saved = loadDraft();
    const finished = attempt && saved?.attemptId === attempt.attemptId && (attempt.result === "cancelled" || attempt.result === "failed");
    if (!imported || (saved?.pending && !finished)) return;
    const draft: RequestDraft = { text, tags: selected.map((id) => ({ id, label: tagEngine.tagLabel(id) })),
      files: files.files.map(({ id }) => ({ id })), budget: params.budget, deadline: params.deadline,
      deadlineDate: params.deadlineDate, cityId: params.cityId, channelOptIn: params.channel };
    const failed = !saveDraft(draft, false, { imported: true });
    queueMicrotask(() => setStorageFailed(failed));
  }, [imported, text, selected, files.files, params, attempt]);

  // OAuth reload loses React state. Restore this draft only after its own attempt ends.
  useEffect(() => {
    if (!attempt || attempt.result === "published") return;
    const saved = loadDraft();
    if (!saved?.pending || !saved.imported || saved.attemptId !== attempt.attemptId || imported) return;
    queueMicrotask(() => {
      const current = loadDraft();
      if (!current?.pending || current.attemptId !== attempt.attemptId) return;
      if (current.draft.files.length) {
        saveDraft(current.draft, false, { imported: true });
        setStoredWithFiles(current.draft);
        return;
      }
      if (text.trim() || files.items.length || selected.length || params.budget !== null || params.deadline !== null || params.deadlineDate !== null || params.cityId !== null || params.remote) return;
      saveDraft(current.draft, false, { imported: true });
      importHandlers.current.applyDraft(current.draft, false);
    });
  }, [attempt, imported, text, files.items.length, selected.length, params]);

  return { link, conflict, setConflict, imported, setImported, storageFailed, setStorageFailed, dateNotice,
    storedWithFiles, attempt, paramsVersion, acceptIncoming };
};
