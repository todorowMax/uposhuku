"use client";

import { useId, useLayoutEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { firstStepsAck, firstStepsCopy, type FirstStepsTypes } from "./first-steps-copy";
import { FirstStepsSpotlight } from "./first-steps-spotlight";
import { useFirstSteps } from "./use-first-steps";
import { useFirstStepsNoticeTop } from "./use-first-steps-dock";
import { useFirstStepsMotion } from "./use-first-steps-motion";
import "./first-steps.css";

const appControl = "button, a[href], input, textarea, select, [aria-haspopup], [data-slot], .maplibregl-marker";

export const FirstSteps = ({ audience }: { audience: FirstStepsTypes.Role }) => {
  const titleId = useId();
  const bodyId = useId();
  const { dismissed, open, show, close } = useFirstSteps(audience);
  const motion = useFirstStepsMotion(open);
  const { triggerRef, panelRef, innerRef } = motion;
  const returnToList = useRef(false);
  const [sideOffset, setSideOffset] = useState(12);
  const noticeTop = useFirstStepsNoticeTop();
  const { title, body, help, close: closeLabel } = firstStepsCopy[audience];

  /** Поле, яке лишається світлим під затемненням: форма запиту або блок кнопки профілю. */
  const [spotlightTarget, setSpotlightTarget] = useState<HTMLElement | null>(null);

  const dismiss = (focusList: boolean) => {
    returnToList.current = focusList;
    motion.close(() => close(true));
  };

  useLayoutEffect(() => {
    const trigger = triggerRef.current;
    setSpotlightTarget(open && trigger ? (trigger.closest<HTMLElement>("form") ?? trigger.parentElement) : null);
    if (!trigger || !open) return;
    if (audience === "performer") {
      const { top } = trigger.getBoundingClientRect();
      setSideOffset(noticeTop === null ? 12 : Math.max(12, top - noticeTop + 12));
      return;
    }

    const form = trigger.closest("form");
    if (!form) return;
    const update = () => {
      const formBottom = form.getBoundingClientRect().bottom;
      const triggerBottom = trigger.getBoundingClientRect().bottom;
      setSideOffset(Math.max(12, formBottom - triggerBottom + 12));
    };
    const observer = new ResizeObserver(update);
    observer.observe(form);
    update();
    return () => observer.disconnect();
  }, [audience, noticeTop, open, triggerRef]);

  return (
    <>
      <FirstStepsSpotlight target={spotlightTarget} />
    <Popover open={open} onOpenChange={(next) => next ? show() : dismiss(true)}>
      <PopoverTrigger asChild>
        <Button
          ref={triggerRef}
          variant="bare"
          hidden={dismissed}
          aria-label={help}
          className="first-steps-trigger first-steps-point"
          data-audience={audience}
        >
          <span aria-hidden className="first-steps-dot">
            <span className="first-steps-dot-core">!</span>
          </span>
        </Button>
      </PopoverTrigger>
      <PopoverContent
        ref={panelRef}
        side={audience === "customer" ? "bottom" : "top"}
        align="center"
        sideOffset={sideOffset}
        aria-labelledby={titleId}
        aria-describedby={bodyId}
        className="first-steps-popover"
        onEscapeKeyDown={(event) => {
          event.preventDefault();
          dismiss(true);
        }}
        onInteractOutside={(event) => {
          event.preventDefault();
          const target = event.target;
          if (!(target instanceof Element) || triggerRef.current?.contains(target)) return;
          if (event.detail.originalEvent.type === "focusin" || target.closest(appControl)) {
            close(false);
            return;
          }
          dismiss(false);
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          if (returnToList.current) {
            const target = document.getElementById("first-steps-launcher") ?? document.querySelector<HTMLButtonElement>(".legend-button");
            target?.focus({ preventScroll: true });
          }
          returnToList.current = false;
        }}
      >
        <div ref={innerRef} className="first-steps-body">
          <div className="min-w-0">
            <p id={titleId} className="font-semibold">{title}</p>
            <p id={bodyId} className="mt-1 text-sm text-ink-muted">{body}</p>
            <Button variant="bare" className="first-steps-ack" onClick={() => dismiss(true)}>
              {firstStepsAck}
            </Button>
          </div>
          <Button variant="icon" aria-label={closeLabel} className="shrink-0" onClick={() => dismiss(true)}>
            <X className="size-4" aria-hidden />
          </Button>
        </div>
      </PopoverContent>
    </Popover>
    </>
  );
};
