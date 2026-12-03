"use client";

import { useId, type RefObject } from "react";
import { CircleHelp, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useFirstSteps } from "./use-first-steps";
import "./first-steps.css";

export namespace FirstStepsTypes {
  export type Role = "customer" | "performer";
  export type Props = {
    audience: Role;
    skipAutomatic: RefObject<boolean>;
  };
}

const copy = {
  customer: {
    title: "Опишіть, що потрібно зробити",
    body: "Натисніть «Знайти виконавців» і увійдіть, щоб опублікувати запит. Ми збережемо опис, поки ви входите. Для публікації можемо попросити підтвердити номер телефону.",
    help: "Як опублікувати запит",
    close: "Закрити підказку про запит",
  },
  performer: {
    title: "Як стати виконавцем",
    body: "Увійдіть, створіть профіль і додайте приклад роботи, щоб замовники бачили, що ви вмієте. Після публікації відкрийте «Запити для вас» у меню акаунта, щоб відгукнутися. Для позначки на карті оберіть розміщення.",
    help: "Як створити профіль виконавця",
    close: "Закрити підказку для виконавця",
  },
} as const;

export const FirstSteps = ({ audience, skipAutomatic }: FirstStepsTypes.Props) => {
  const titleId = useId();
  const bodyId = useId();
  const { opening, changeOpen } = useFirstSteps(audience, skipAutomatic);
  const { title, body, help, close } = copy[audience];

  return (
    <Popover open={opening !== null} onOpenChange={changeOpen}>
      <PopoverTrigger asChild>
        <Button variant="icon" aria-label={help} className="first-steps-trigger">
          <CircleHelp className="size-4" aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        side={audience === "customer" ? "bottom" : "top"}
        align="center"
        sideOffset={12}
        aria-labelledby={titleId}
        aria-describedby={bodyId}
        className="first-steps-popover"
        onOpenAutoFocus={(event) => {
          if (opening === "automatic") event.preventDefault();
        }}
        onInteractOutside={(event) => {
          const target = event.target;
          if (target instanceof Element && target.closest(".first-steps-popover, .first-steps-trigger")) {
            event.preventDefault();
          }
          if (opening === "automatic" && event.detail.originalEvent.type === "focusin") {
            event.preventDefault();
          }
        }}
      >
        <div className="first-steps-body">
          <div className="min-w-0">
            <p id={titleId} className="font-semibold">{title}</p>
            <p id={bodyId} className="mt-1 text-sm text-ink-muted">{body}</p>
          </div>
          <Button variant="icon" aria-label={close} className="shrink-0" onClick={() => changeOpen(false)}>
            <X className="size-4" aria-hidden />
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
};
