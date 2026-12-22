"use client";

import { useCallback, useEffect, useId, useRef, useState, type RefObject } from "react";
import dynamic from "next/dynamic";
import { Files } from "lucide-react";
import { otherComposerLayer } from "@/components/composer/use-draft-link-import";
import { Button } from "@/components/ui/button";
import type { StoredDraft } from "@/lib/requests/draft";
import { useKeyboardInset } from "@/lib/ui/use-keyboard-inset";
import { useMediaQuery } from "@/lib/ui/use-media-query";

const DraftLibrary = dynamic(() => import("./draft-library").then((module) => module.DraftLibrary), {
  ssr: false,
  loading: () => <span className="draft-library-loading" role="status">Завантажуємо чернетки…</span>,
});

const anotherPickerIsOpen = () => Boolean(otherComposerLayer() || document.querySelector(".group-preview"));

export namespace DraftLibraryControlTypes {
  export type Props = {
    drafts: StoredDraft[];
    currentId: string | null;
    inputRef: RefObject<HTMLTextAreaElement | null>;
    blocked: boolean;
    stale: boolean;
    onSelect: (id: string) => boolean;
    onDelete: (entry: StoredDraft) => boolean;
  };
}

export const DraftLibraryControl = ({ drafts, currentId, inputRef, blocked, stale, onSelect, onDelete }: DraftLibraryControlTypes.Props) => {
  const [status, setStatus] = useState<"idle" | "open" | "closed">("idle");
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const dockRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<(() => void) | null>(null);
  const registerClose = useCallback((handler: (() => void) | null) => { closeRef.current = handler; }, []);
  const panelId = useId();
  const desktop = useMediaQuery("(min-width: 768px)");
  const hasDrafts = drafts.some(({ pending }) => !pending);
  const visible = status === "open" && !blocked;
  const close = useCallback(() => setStatus("closed"), []);
  useKeyboardInset(dockRef, hasDrafts || visible, setKeyboardOpen);

  useEffect(() => {
    if (status !== "open") return;
    if (!visible) { queueMicrotask(close); return; }
    const observer = new MutationObserver(() => {
      if (anotherPickerIsOpen()) close();
    });
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-state"] });
    return () => observer.disconnect();
  }, [close, status, visible]);

  const toggle = () => {
    if (visible) {
      if (closeRef.current) closeRef.current();
      else close();
      return;
    }
    if (blocked || anotherPickerIsOpen()) return;
    inputRef.current?.blur();
    triggerRef.current?.focus({ preventScroll: true });
    setStatus("open");
  };

  if (!hasDrafts && status === "idle") return null;
  return (
    <div className="draft-library-dock" ref={dockRef}>
      {hasDrafts && (!keyboardOpen || visible) && <Button ref={triggerRef} variant="secondary" className="draft-library-trigger" aria-expanded={visible} aria-pressed={visible}
        aria-controls={visible ? panelId : undefined} onClick={toggle} disabled={blocked}>
        <Files aria-hidden className="size-4" />
        Чернетки · {drafts.length}
      </Button>}
      {status !== "idle" && <DraftLibrary id={panelId} open={visible} desktop={desktop} drafts={drafts} currentId={currentId} inputRef={inputRef}
        stale={stale} onDelete={onDelete} onSelect={onSelect} onClose={close} opener={triggerRef} registerClose={registerClose} />}
    </div>
  );
};
