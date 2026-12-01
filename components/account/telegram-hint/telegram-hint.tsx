"use client";

// components/account/telegram-hint/telegram-hint.tsx
//
// Підказка новому акаунту (DESIGN.md, «Сповіщення й Telegram»): тост із перемикачем, що відкриває бота. Вантажиться
// через `TelegramHintGate`; коли його показувати, вирішує `use-telegram-hint.ts`.

import { useTelegramHint } from "@/components/account/telegram-hint/use-telegram-hint";
import { TelegramWaiting } from "@/components/account/parts/telegram-waiting";
import { SwitchField } from "@/components/ui/switch";
import { Toast } from "@/components/ui/toast";
import { cancelTelegramLink, startTelegramLink } from "@/lib/telegram/link-client";

export namespace TelegramHintTypes {
  export type Props = { userId: string };
}

const accountButton = () => document.querySelector<HTMLElement>(".account-avatar");

export const TelegramHint = ({ userId }: TelegramHintTypes.Props) => {
  const { telegram, visible, closing, success, dismiss, remove } = useTelegramHint(userId);
  if (!visible) return null;
  return (
    <Toast title="Сповіщення в Telegram" closing={closing} onDismiss={dismiss} onClosed={remove} returnFocusTo={accountButton}>
      <div role="status" className="grid gap-1.5">
        <p className="text-xs leading-snug text-ink-muted">Нові пропозиції, повідомлення й дії по угодах приходитимуть у Telegram.</p>
        {success && <p className="text-sm font-semibold text-ink">Підключено</p>}
        {!success && telegram.waiting && <TelegramWaiting />}
        {!success && telegram.error && <p className="auth-error text-xs">{telegram.error}</p>}
      </div>
      <SwitchField
        id="telegram-hint-switch"
        label="Увімкнути"
        checked={success || telegram.starting || telegram.waiting}
        disabled={success}
        onCheckedChange={(on) => (on ? void startTelegramLink() : cancelTelegramLink())}
      />
    </Toast>
  );
};
