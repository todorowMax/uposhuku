"use client";

import { useId, useState, type CSSProperties } from "react";
import { ChevronDown, ListChecks, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useFirstStepsAvailability } from "@/components/map/use-first-steps-availability";
import { firstStepsCopy, firstStepsRoles, type FirstStepsTypes } from "./first-steps-copy";
import { useFirstStepsDock } from "./use-first-steps-dock";
import { useFirstStepsMotion } from "./use-first-steps-motion";
import "./first-steps.css";

export const FirstStepsHub = () => {
  const available = useFirstStepsAvailability();
  const noticeHeight = useFirstStepsDock();
  if (!available) return null;
  return <FirstStepsLauncher noticeHeight={noticeHeight} />;
};

const FirstStepsLauncher = ({ noticeHeight }: { noticeHeight: number | undefined }) => {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<FirstStepsTypes.Role | null>(null);
  const titleId = useId();
  const motion = useFirstStepsMotion(open);
  const { triggerRef, panelRef, innerRef } = motion;

  const close = () => motion.close(() => {
    setOpen(false);
    setSelected(null);
  });

  return (
    <div className="first-steps-dock" style={{ "--first-steps-notice-height": noticeHeight === undefined ? undefined : `${noticeHeight}px` } as CSSProperties}>
      <Popover open={open} onOpenChange={(next) => next ? setOpen(true) : close()}>
        <PopoverTrigger asChild>
          <Button ref={triggerRef} id="first-steps-launcher" variant="bare" className="first-steps-trigger first-steps-launcher">
            <span className="first-steps-launcher-shape">
              <ListChecks className="size-4 shrink-0" aria-hidden />
              Перші кроки
            </span>
          </Button>
        </PopoverTrigger>
        <PopoverContent ref={panelRef} side="top" className="first-steps-popover first-steps-hub" aria-labelledby={titleId}>
          <div ref={innerRef} className="p-4">
            <div className="mb-2 flex items-center justify-between gap-3">
              <p id={titleId} className="font-semibold">Перші кроки</p>
              <Button variant="icon" aria-label="Закрити перші кроки" onClick={close}>
                <X className="size-4" aria-hidden />
              </Button>
            </div>
            <ul className="grid gap-2">
              {firstStepsRoles.map((audience) => (
                <FirstStepsItem
                  key={audience}
                  audience={audience}
                  expanded={selected === audience}
                  toggle={() => setSelected(selected === audience ? null : audience)}
                />
              ))}
            </ul>
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
};

const FirstStepsItem = ({ audience, expanded, toggle }: { audience: FirstStepsTypes.Role; expanded: boolean; toggle: () => void }) => {
  const textId = useId();
  const { help, steps } = firstStepsCopy[audience];

  return (
    <li>
      <Button variant="bare" className="first-steps-item" aria-expanded={expanded} aria-controls={textId} onClick={toggle}>
        {help}
        <ChevronDown className="size-4 shrink-0" aria-hidden />
      </Button>
      <div id={textId} hidden={!expanded} className="px-3 pt-2 pb-1 text-sm text-ink-muted">
        <ol className="list-decimal space-y-1 pl-5">
          {steps.map((step) => <li key={step}>{step}</li>)}
        </ol>
      </div>
    </li>
  );
};
