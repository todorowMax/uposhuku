"use client";

import dynamic from "next/dynamic";
import { useEffect } from "react";
import { useActiveRequest } from "@/lib/requests/offers";
import { useSidePanel } from "@/lib/requests/side-panel";
import { sessionStore } from "@/lib/auth/client";
import { useStore } from "@/lib/store";
import { wantsHint } from "@/lib/telegram/hint";
import { useTelegramStatus } from "@/lib/telegram/use-telegram";

// Бокові панелі вантажимо, коли вони потрібні: пропозиції з'являються з відкритим запитом,
// стрічка в режимі «Запити» для виконавця. До того їхній код не входить у перше завантаження.
const loadOffers = () => import("@/components/requests/offers-panel").then((module) => module.OffersPanel);
const loadFeed = () => import("@/components/requests/feed-panel").then((module) => module.FeedPanel);
const OffersPanel = dynamic(loadOffers, { ssr: false });
const FeedPanel = dynamic(loadFeed, { ssr: false });

/** Пропозиції живуть і тоді, коли праворуч стрічка: вони рахують нові відгуки, доки запит відкритий. */
export const OffersPanelGate = () => {
  const request = useActiveRequest();
  return request?.status === "open" ? <OffersPanel /> : null;
};

export const FeedPanelGate = () => {
  const { kind } = useSidePanel();
  return kind === "feed" ? <FeedPanel /> : null;
};

const TelegramHint = dynamic(() => import("@/components/account/telegram-hint/telegram-hint").then((module) => module.TelegramHint), { ssr: false });

/** Читає стан Telegram для того, хто увійшов (червона точка), а новому акаунту вантажить підказку. */
export const TelegramHintGate = () => {
  const session = useStore(sessionStore);
  const user = session.status === "user" ? session.user : null;
  useTelegramStatus(user?.id ?? null);
  return user && wantsHint(user) ? <TelegramHint key={user.id} userId={user.id} /> : null;
};

const PRELOAD = [loadOffers, loadFeed, () => import("@/components/profile/profile-editor"), () => import("@/components/placement/placement-panel"), () => import("@/components/deals/deal-composer/deal-composer-screen"), () => import("@/components/deals/terms-form/terms-screen")];

/** Коли сторінка вільна, підтягуємо код панелей: відкриття тоді не чекає мережі. */
export const PanelPreload = () => {
  useEffect(() => {
    const run = () => PRELOAD.forEach((load) => void load());
    if (typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(run, { timeout: 4000 });
      return () => window.cancelIdleCallback(id);
    }
    const id = window.setTimeout(run, 2000);
    return () => window.clearTimeout(id);
  }, []);
  return null;
};
