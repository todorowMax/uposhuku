"use client";

// Рядок Telegram: перемикач каналу, а під ним дія за станом підключення.

import { Send } from "@/components/icons";
import { NotificationRow } from "@/components/account/parts/notification-row";
import { TelegramWaiting } from "@/components/account/parts/telegram-waiting";
import { Button } from "@/components/ui/button";
import { NoticeDot } from "@/components/ui/notice-dot";
import { setPrefs, usePrefs } from "@/lib/notifications";
import { disconnectTelegram, startTelegramLink, useTelegram } from "@/lib/telegram/link-client";
import { useTelegramMissing } from "@/lib/telegram/use-telegram";

export namespace TelegramRowTypes {
  export type Props = { hint: string };
}

export const TelegramRow = ({ hint }: TelegramRowTypes.Props) => {
  const prefs = usePrefs();
  const telegram = useTelegram();
  const missing = useTelegramMissing();
  return (
    <div>
      <NotificationRow
        icon={<Send className="size-4.5" />}
        title={
          <>
            Telegram
            {missing && <NoticeDot label=", не підключено" className="ml-1.5" />}
          </>
        }
        hint={hint}
        checked={prefs.channels.telegram && telegram.linked}
        disabled={!telegram.available || !telegram.linked}
        onChange={(telegramOn) => setPrefs({ channels: { telegram: telegramOn } })}
      />
      {telegram.available && (
        <div className="notif-actions">
          {telegram.linked ? (
            <Button variant="link" className="text-xs" onClick={() => void disconnectTelegram()}>
              Відключити
            </Button>
          ) : telegram.waiting ? (
            <TelegramWaiting />
          ) : (
            <Button variant="secondary" className="min-h-9 px-4 text-sm" disabled={telegram.starting} onClick={() => void startTelegramLink()}>
              {telegram.blocked ? "Підключити ще раз" : "Підключити"}
            </Button>
          )}
        </div>
      )}
    </div>
  );
};
