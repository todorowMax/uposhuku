"use client";

// components/phone/phone-needed.tsx
//
// Блок «Підтвердіть номер» замість того, що без номера не показується (відгуки на запит, листування). Кнопка відкриває
// шторку номера (lib/phone/client.ts); після підтвердження права перечитуються, і список відкривається сам.

import { Button } from "@/components/ui/button";
import { askPhone } from "@/lib/phone/client";
import type { PermissionTypes } from "@/lib/permissions/types";

export namespace PhoneNeededTypes {
  export interface Props {
    /** Що саме закрито: «Підтвердіть номер, щоб побачити відгуки». */
    title: string;
    /** Дія з таблиці прав: іде в аналітику показу шторки. */
    action: PermissionTypes.Action;
  }
}

export const PhoneNeeded = ({ title, action }: PhoneNeededTypes.Props) => (
  <div role="status" className="grid justify-items-start gap-2 px-1.5 py-4 text-sm text-ink-muted">
    <p>{title}</p>
    <Button variant="secondary" className="w-auto" onClick={() => void askPhone(action)}>
      Підтвердити номер
    </Button>
  </div>
);
