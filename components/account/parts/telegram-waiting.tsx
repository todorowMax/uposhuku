"use client";

// Очікування Start у боті: той самий блок у налаштуваннях і в підказці. Посилання лишається на випадок,
// коли браузер не відкрив нове вікно.

import { Loader2 } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { cancelTelegramLink, useTelegram } from "@/lib/telegram/link-client";

export const TelegramWaiting = () => {
  const { url } = useTelegram();
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <span className="inline-flex items-center gap-1.5 text-xs text-ink-muted">
        <Loader2 className="size-3.5 animate-spin" />
        Чекаємо підтвердження
      </span>
      {url && (
        <a href={url} target="_blank" rel="noopener noreferrer" className="auth-link text-xs">
          Відкрити Telegram
        </a>
      )}
      <Button variant="link" className="text-xs" onClick={cancelTelegramLink}>
        Скасувати
      </Button>
    </div>
  );
};
