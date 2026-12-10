"use client";

import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type MouseEvent, type RefObject } from "react";
import { ChevronLeft, ChevronRight, Trash2, X } from "lucide-react";
import { otherComposerLayer } from "@/components/composer/use-draft-link-import";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import type { StoredDraft } from "@/lib/requests/draft";
import { requestFacts } from "@/lib/requests/format";
import { prefersReducedMotion } from "@/lib/ui/media";
import { enterLayer } from "@/lib/ui/transitions";
import { useLayerExit } from "@/lib/ui/use-layer-exit";

export namespace DraftLibraryTypes {
  export type Props = {
    id: string;
    open: boolean;
    desktop: boolean;
    drafts: StoredDraft[];
    currentId: string | null;
    inputRef: RefObject<HTMLTextAreaElement | null>;
    opener: RefObject<HTMLButtonElement | null>;
    registerClose: (handler: (() => void) | null) => void;
    stale: boolean;
    onDelete: (entry: StoredDraft) => boolean;
    onSelect: (id: string) => boolean;
    onClose: () => void;
  };
  export type CardProps = {
    value: StoredDraft;
    current: boolean;
    stale: boolean;
    onAskDelete: (entry: StoredDraft, button: HTMLButtonElement) => void;
    onChoose: (id: string, event: MouseEvent<HTMLButtonElement>) => void;
  };
}

const CHANGED = new Intl.DateTimeFormat("uk-UA", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

const DraftCard = ({ value, current, stale, onAskDelete, onChoose }: DraftLibraryTypes.CardProps) => {
  const { deadlineDate, ...draft } = value.draft;
  const facts = requestFacts({ ...draft, deadlineDate: deadlineDate && /^\d{4}-\d{2}-\d{2}$/.test(deadlineDate) ? deadlineDate : null }, new Date());
  if (value.remote) facts.push("Віддалено");
  const label = draft.text.trim().slice(0, 60) || "Без опису";
  const blocked = value.pending || (current && stale);
  const unavailable = value.pending || value.draft.files.length > 0;
  return (
    <li className="draft-library-slide">
      <Button variant="choice" className="draft-library-card" aria-current={current || undefined}
        disabled={unavailable && !current} onClick={(event) => onChoose(value.id, event)}>
        <span className="draft-library-card-meta">
          <span>{current ? "Зараз у редакторі" : "Чернетка"}</span>
          {value.updatedAt !== null && <span>{CHANGED.format(value.updatedAt)}</span>}
        </span>
        <span className="line-clamp-3 break-words">{draft.text.trim() || "Без опису"}</span>
        <span className="line-clamp-2 text-xs text-ink-muted">
          {[...facts, ...draft.tags.slice(0, 2).map(({ label }) => label),
            ...(value.pending ? ["Публікується"] : []), ...(value.draft.files.length ? ["З файлами"] : [])].join(" · ")}
        </span>
      </Button>
      {/* Корзина в куті картки: окрема кнопка поруч із карткою, не всередині неї. */}
      <Button variant="icon" className="draft-library-trash" disabled={blocked}
        aria-label={blocked ? (value.pending ? "Видалити чернетку неможливо: дочекайтеся публікації" : "Видалити чернетку неможливо: спершу відновіть чернетку") : `Видалити чернетку: ${label}`}
        title={blocked ? (value.pending ? "Дочекайтеся публікації" : "Спершу відновіть чернетку") : "Видалити чернетку"}
        onClick={(event) => onAskDelete(value, event.currentTarget)}>
        <Trash2 aria-hidden className="size-4" />
      </Button>
    </li>
  );
};

const useDraftTrack = (open: boolean, desktop: boolean, count: number) => {
  const track = useRef<HTMLUListElement>(null);
  const [edges, setEdges] = useState({ start: true, end: false });
  const sync = () => {
    const node = track.current;
    if (!node) return;
    const start = node.scrollLeft < 1;
    const end = node.scrollLeft + node.clientWidth >= node.scrollWidth - 1;
    setEdges((current) => current.start === start && current.end === end ? current : { start, end });
  };
  useEffect(() => {
    if (!open || typeof ResizeObserver === "undefined" || !track.current) return;
    const observer = new ResizeObserver(sync);
    observer.observe(track.current);
    sync();
    return () => observer.disconnect();
  }, [open, desktop, count]);
  const step = (direction: -1 | 1) => {
    const node = track.current;
    const first = node?.firstElementChild;
    if (!node || !first) return;
    const gap = Number.parseFloat(window.getComputedStyle(node).columnGap) || 0;
    node.scrollBy({ left: direction * (first.getBoundingClientRect().width + gap), behavior: prefersReducedMotion() ? "auto" : "smooth" });
  };
  return { track, edges, sync, step };
};

export const DraftLibrary = ({ id, open, desktop, drafts, currentId, inputRef, opener, registerClose, stale, onDelete, onSelect, onClose }: DraftLibraryTypes.Props) => {
  const panelRef = useRef<HTMLElement>(null);
  const focusOnClose = useRef<RefObject<HTMLElement | null> | null>(null);
  const closing = useRef(false);
  const closeButton = useRef<HTMLButtonElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const deleteButton = useRef<HTMLButtonElement | null>(null);
  const [confirming, setConfirming] = useState<StoredDraft | null>(null);
  const [deleteMessage, setDeleteMessage] = useState<{ error: boolean; text: string } | null>(null);
  const cancelDelete = () => {
    setConfirming(null);
    requestAnimationFrame(() => deleteButton.current?.isConnected ? deleteButton.current.focus() : closeButton.current?.focus());
  };

  const confirmDelete = () => {
    if (!confirming) return;
    const deleted = onDelete(confirming);
    setConfirming(null);
    setDeleteMessage(deleted
      ? { error: false, text: "Чернетку видалено." }
      : { error: true, text: "Не вдалося видалити чернетку. Вона могла змінитися. Спробуйте ще раз." });
    requestAnimationFrame(() => closeButton.current?.focus({ preventScroll: true }));
  };
  const { track, edges, sync, step } = useDraftTrack(open, desktop, drafts.length);
  const ordered = [...drafts].sort((a, b) => Number(b.id === currentId) - Number(a.id === currentId) || (b.updatedAt ?? 0) - (a.updatedAt ?? 0));

  const closeStrip = useLayerExit({
    layer: () => panelRef.current,
    edge: () => "bottom",
    close: () => {
      const target = focusOnClose.current;
      onClose();
      requestAnimationFrame(() => target?.current?.focus({ preventScroll: true }));
    },
  });

  const close = () => {
    setConfirming(null);
    setDeleteMessage(null);
    if (!desktop) { onClose(); return; }
    if (closing.current) return;
    closing.current = true;
    if (panelRef.current?.contains(document.activeElement)) focusOnClose.current ??= opener.current ? opener : inputRef;
    closeStrip();
    if (panelRef.current) panelRef.current.inert = true;
  };

  useLayoutEffect(() => {
    if (confirming) cancelButton.current?.focus({ preventScroll: true });
  }, [confirming]);

  const escapeConfirmation = (event: KeyboardEvent | { preventDefault: () => void }) => {
    if (!confirming) return;
    event.preventDefault();
    cancelDelete();
  };
  const closeFromKey = useEffectEvent((event: KeyboardEvent) => {
    if (confirming) escapeConfirmation(event);
    else close();
  });
  useEffect(() => {
    if (!open || !desktop) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) closeFromKey(event);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, desktop]);

  useLayoutEffect(() => {
    registerClose(close);
    return () => registerClose(null);
  });
  useLayoutEffect(() => {
    if (!open) return;
    focusOnClose.current = null;
    closing.current = false;
    if (!desktop || !panelRef.current) return;
    const tween = enterLayer(panelRef.current, "bottom");
    return () => { tween.kill(); };
  }, [open, desktop]);

  const choose = (id: string, event: MouseEvent<HTMLButtonElement>) => {
    if (closing.current) return;
    if (id === currentId) { close(); return; }
    if (!onSelect(id)) { close(); return; }
    const focusEditor = event.detail === 0 || !window.matchMedia("(pointer: coarse)").matches;
    focusOnClose.current = focusEditor ? inputRef : opener;
    close();
  };

  const header = (
    <div className="draft-library-head">
      <div>
        {desktop ? <h2 className="text-base font-semibold">Чернетки</h2> :
          <SheetTitle className="text-base font-semibold">Чернетки</SheetTitle>}
        {desktop ? <p className="text-xs text-ink-muted">Збережені в цьому браузері</p> :
          <SheetDescription className="text-xs text-ink-muted">Збережені в цьому браузері</SheetDescription>}
      </div>
      <Button ref={closeButton} variant="icon" aria-label="Закрити чернетки" onClick={close}><X aria-hidden className="size-4" /></Button>
    </div>
  );

  const contents = (
    <>
      {header}
      <div className="draft-library-feedback">
        <p role="status">{deleteMessage?.error === false ? deleteMessage.text : ""}</p>
        {deleteMessage?.error && <p role="alert">{deleteMessage.text}</p>}
      </div>
      {confirming && (
        <div className="draft-library-confirm">
          <div>
            <p className="font-semibold">Видалити чернетку?</p>
            <p className="line-clamp-2 break-words">{confirming.draft.text.trim() || "Без опису"}</p>
            <p className="text-xs text-ink-muted">{confirming.id === currentId
              ? "Поточний текст і налаштування в редакторі буде видалено."
              : "Цю чернетку не можна буде відновити."}</p>
          </div>
          <div className="draft-library-confirm-actions">
            <Button ref={cancelButton} variant="secondary" onClick={cancelDelete}>Скасувати</Button>
            <Button onClick={confirmDelete}>Видалити назавжди</Button>
          </div>
        </div>
      )}
      <div inert={Boolean(confirming)} hidden={Boolean(confirming)}>
        {ordered.length > 0 ? (
          <ul className="draft-library-track" ref={track} onScroll={sync} aria-label="Збережені чернетки">
            {ordered.map((entry) => (
              <DraftCard key={entry.id} value={entry} current={entry.id === currentId} stale={stale} onChoose={choose}
                onAskDelete={(value, button) => { deleteButton.current = button; setDeleteMessage(null); setConfirming(value); }} />
            ))}
          </ul>
        ) : <p className="draft-library-feedback">Збережених чернеток немає.</p>}
        {ordered.length > 1 && <div className="draft-library-nav">
          <Button variant="icon" aria-label="Попередні чернетки" disabled={edges.start} onClick={() => step(-1)}>
            <ChevronLeft aria-hidden className="size-5" />
          </Button>
          <Button variant="icon" aria-label="Наступні чернетки" disabled={edges.end} onClick={() => step(1)}>
            <ChevronRight aria-hidden className="size-5" />
          </Button>
        </div>}
      </div>
    </>
  );

  if (desktop) {
    return open ? <section id={id} ref={panelRef} className="draft-library-strip" aria-label="Чернетки">{contents}</section> : null;
  }
  return (
    <Sheet open={open} onOpenChange={(value) => { if (!value) close(); }}>
      <SheetContent id={id} data-draft-library onEscapeKeyDown={escapeConfirmation} onCloseAutoFocus={(event) => {
        if (otherComposerLayer()) { event.preventDefault(); return; }
        event.preventDefault();
        (focusOnClose.current?.current ?? opener.current ?? inputRef.current)?.focus({ preventScroll: true });
      }}>
        {contents}
      </SheetContent>
    </Sheet>
  );
};
