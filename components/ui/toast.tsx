"use client";

// components/ui/toast.tsx
//
// Тост: невелика картка внизу, що нічого не блокує й не забирає фокус (DESIGN.md, «Де що живе»). Входить і виходить
// шаром знизу; закривається хрестиком або Escape, коли фокус усередині, сама за таймером не зникає. `closing`
// запускає вихід, `onClosed` знімає тост з екрана. Стилі: .ui-toast* в ui-primitives.css.

import { useEffect, useId, useLayoutEffect, useRef } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { enterLayer, exitLayer } from "@/lib/ui/transitions";

export namespace ToastTypes {
  export type Props = {
    title: string;
    closing: boolean;
    onDismiss: () => void;
    onClosed: () => void;
    /** Куди віддати фокус після закриття, якщо він був у тості. */
    returnFocusTo?: () => HTMLElement | null;
    children: React.ReactNode;
  };
}

const Toast = ({ title, closing, onDismiss, onClosed, returnFocusTo, children }: ToastTypes.Props) => {
  const ref = useRef<HTMLElement>(null);
  const titleId = useId();

  useLayoutEffect(() => {
    const tween = enterLayer(ref.current, "bottom");
    return () => {
      tween.kill();
    };
  }, []);

  // Слухач на самому тості: Escape діє, лише коли фокус усередині, і далі не йде.
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      onDismiss();
    };
    node.addEventListener("keydown", onKey);
    return () => node.removeEventListener("keydown", onKey);
  }, [onDismiss]);

  useEffect(() => {
    const node = ref.current;
    if (!closing || !node) return;
    const tween = exitLayer(node, "bottom", () => {
      if (node.contains(document.activeElement)) returnFocusTo?.()?.focus();
      onClosed();
    });
    return () => {
      tween.kill();
    };
  }, [closing, onClosed, returnFocusTo]);

  return (
    <section ref={ref} aria-labelledby={titleId} className="ui-toast">
      <div className="flex items-start justify-between gap-2">
        <h2 id={titleId} className="pt-3 text-sm font-semibold text-ink">
          {title}
        </h2>
        <Button variant="bare" aria-label="Закрити" className="ui-toast-close" onClick={onDismiss}>
          <X aria-hidden className="size-4" />
        </Button>
      </div>
      {children}
    </section>
  );
};

export { Toast };
