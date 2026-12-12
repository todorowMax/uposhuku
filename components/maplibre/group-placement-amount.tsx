"use client";

import { Info } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { Performer } from "@/lib/map/types";
import { MIN_PAYMENT } from "@/lib/placement/pricing";
import { usePlacementComparison } from "./use-placement-comparison";

const amountFormat = new Intl.NumberFormat("uk-UA");

export namespace GroupPlacementAmountTypes {
  export type Props = { performer: Performer; onClose: () => void };
}

const Comparison = ({ performer, onClose }: GroupPlacementAmountTypes.Props) => {
  const { message, open, action } = usePlacementComparison(performer, onClose);
  return (
    <>
      <p className="font-semibold">Просування на карті</p>
      <p className="my-2 flex justify-between gap-3">
        Сплачено за розміщення на карті <strong className="whitespace-nowrap">{amountFormat.format(performer.placementTotal ?? 0)} ₴</strong>
      </p>
      <p>У межах рівня вище той, у кого більша сума. За однакової суми вище той, хто досяг її раніше.</p>
      {message && <p className="mt-2">{message}</p>}
      {action && <Button variant="secondary" className="mt-3 w-full" onClick={open}>{action}</Button>}
    </>
  );
};

export const GroupPlacementAmount = ({ performer, onClose }: GroupPlacementAmountTypes.Props) => {
  const [shown, setShown] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const pinned = useRef(false);
  const restoringFocus = useRef(false);
  const hideTimer = useRef(0);

  const close = () => {
    pinned.current = false;
    setShown(false);
  };
  const cancelHide = () => window.clearTimeout(hideTimer.current);
  useEffect(() => () => window.clearTimeout(hideTimer.current), []);

  const deferHide = () => {
    cancelHide();
    hideTimer.current = window.setTimeout(() => {
      if (!pinned.current && !trigger.current?.matches(":hover, :focus-visible") && !panel.current?.matches(":hover, :focus-within")) close();
    }, 160);
  };
  if (performer.placementTotal === undefined) {
    if (performer.tier !== 2) return null;
    return (
      <span className="group-placement-entry">
        <span className="font-semibold">Старт</span>
        <span>від {amountFormat.format(MIN_PAYMENT)} ₴</span>
      </span>
    );
  }
  const price = `${amountFormat.format(performer.placementTotal)} ₴`;
  return (
    <Popover open={shown} onOpenChange={(next) => next ? setShown(true) : close()}>
      <PopoverTrigger asChild>
        <Button
          variant="bare" ref={trigger} className="group-placement-amount" data-placement-amount=""
          aria-label={`Розміщення: ${performer.name}, ${price}`}
          onPointerEnter={(event) => {
            if (event.pointerType === "mouse") {
              cancelHide();
              setShown(true);
            }
          }}
          onPointerLeave={deferHide}
          onFocus={(event) => {
            if (!restoringFocus.current && event.currentTarget.matches(":focus-visible")) setShown(true);
          }}
          onBlur={deferHide}
          onClick={(event) => {
            event.preventDefault();
            if (pinned.current) close();
            else {
              pinned.current = true;
              cancelHide();
              setShown(true);
            }
          }}
          onKeyDown={(event) => {
            const action = panel.current?.querySelector("button");
            if (shown && action && event.key === "Tab" && !event.shiftKey) {
              event.preventDefault();
              action.focus();
            }
          }}
        >
          {price}<Info aria-hidden className="size-3.5 shrink-0" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        ref={panel} data-placement-hint="" aria-label="Просування на карті"
        className="group-placement-hint" align="end" sideOffset={0}
        onPointerEnter={cancelHide} onPointerLeave={deferHide}
        onOpenAutoFocus={(event) => event.preventDefault()}
        onCloseAutoFocus={(event) => event.preventDefault()}
        onEscapeKeyDown={(event) => {
          event.preventDefault();
          event.stopPropagation();
          close();
          restoringFocus.current = true;
          trigger.current?.focus({ preventScroll: true });
          restoringFocus.current = false;
        }}
      >
        <Comparison performer={performer} onClose={onClose} />
      </PopoverContent>
    </Popover>
  );
};
