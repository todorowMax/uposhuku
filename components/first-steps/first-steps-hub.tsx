"use client";

import { useId, useRef, useState, type CSSProperties } from "react";
import { Check, ChevronDown, Compass, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useFirstStepsAvailability } from "@/components/map/use-first-steps-availability";
import { firstStepsCopy, firstStepsRoles, type FirstStepsTypes } from "./first-steps-copy";
import { completeFirstSteps, markFirstStepRead, useFirstStepRead, useFirstStepsCompleted, useReadFirstStepsCount } from "./use-first-steps";
import { useFirstStepsDock } from "./use-first-steps-dock";
import { useFirstStepsMotion } from "./use-first-steps-motion";
import "./first-steps.css";

export const FirstStepsHub = () => {
  const available = useFirstStepsAvailability();
  const completed = useFirstStepsCompleted();
  const noticeHeight = useFirstStepsDock();
  if (!available || completed) return null;
  return <FirstStepsLauncher noticeHeight={noticeHeight} />;
};

const FirstStepsLauncher = ({ noticeHeight }: { noticeHeight: number | undefined }) => {
  const completing = useRef(false);
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<FirstStepsTypes.Role | null>(null);
  const titleId = useId();
  const readCount = useReadFirstStepsCount();
  const total = firstStepsRoles.length;
  const motion = useFirstStepsMotion(open);
  const { triggerRef, panelRef, innerRef } = motion;

  const close = () => motion.close(() => {
    setOpen(false);
    setSelected(null);
  });

  const finish = () => {
    completing.current = true;
    completeFirstSteps();
  };

  return (
    <div className="first-steps-dock" style={{ "--first-steps-notice-height": noticeHeight === undefined ? undefined : `${noticeHeight}px` } as CSSProperties}>
      <Popover open={open} onOpenChange={(next) => next ? setOpen(true) : close()}>
        <PopoverTrigger asChild>
          <Button ref={triggerRef} id="first-steps-launcher" variant="bare" className="first-steps-trigger first-steps-launcher"
            aria-label={`Перші кроки, прочитано ${readCount} з ${total} підказок`}>
            <span className="first-steps-launcher-shape">
              <Compass className="size-4 shrink-0" aria-hidden />
              <span aria-hidden className="text-xs tabular-nums">{readCount}/{total}</span>
            </span>
          </Button>
        </PopoverTrigger>
        <PopoverContent
          ref={panelRef}
          side="top"
          className="first-steps-popover first-steps-hub"
          aria-labelledby={titleId}
          onCloseAutoFocus={(event) => {
            if (!completing.current) return;
            event.preventDefault();
            document.querySelector<HTMLButtonElement>(".legend-button")?.focus({ preventScroll: true });
          }}
        >
          <div ref={innerRef} className="p-4">
            <div className="mb-2 flex items-center justify-between gap-3">
              <p id={titleId} className="font-semibold">Перші кроки</p>
              <Button variant="icon" aria-label="Закрити перші кроки" onClick={close}>
                <X className="size-4" aria-hidden />
              </Button>
            </div>
            <div className="mb-4 grid gap-2">
              <p className="text-xs text-ink-muted">Прочитано підказок: {readCount} із {total}</p>
              <progress className="first-steps-progress" aria-label="Прочитані підказки" value={readCount} max={total} />
            </div>
            <div className="grid gap-4">
              {firstStepsRoles.map((audience) => (
                <FirstStepsItem
                  key={audience}
                  audience={audience}
                  expanded={selected === audience}
                  toggle={() => {
                    if (selected !== audience) markFirstStepRead(audience);
                    setSelected(selected === audience ? null : audience);
                  }}
                />
              ))}
            </div>
            <div className="mt-4 flex justify-end border-t border-line pt-3">
              <Button variant="secondary" className="px-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tide" onClick={finish}>
                Завершити
              </Button>
            </div>
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
};

const FirstStepsItem = ({ audience, expanded, toggle }: { audience: FirstStepsTypes.Role; expanded: boolean; toggle: () => void }) => {
  const textId = useId();
  const { help, steps } = firstStepsCopy[audience];
  const read = useFirstStepRead(audience);

  return (
    <section>
      <p className="mb-1.5 text-xs font-semibold text-ink-muted">{audience === "customer" ? "Замовникам" : "Виконавцям"}</p>
      <Button variant="bare" className="first-steps-item" aria-expanded={expanded} aria-controls={textId} onClick={toggle}>
        <span className="flex items-center gap-2">
          {read && <Check className="size-4 shrink-0 text-tide" aria-hidden />}
          {help}
        </span>
        <ChevronDown className="size-4 shrink-0" aria-hidden />
      </Button>
      <div id={textId} hidden={!expanded} className="px-3 pt-2 pb-1 text-sm text-ink-muted">
        <ol className="list-decimal space-y-1 pl-5">
          {steps.map((step) => <li key={step}>{step}</li>)}
        </ol>
      </div>
    </section>
  );
};
