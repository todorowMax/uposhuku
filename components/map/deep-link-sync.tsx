"use client";

import { useEffect, useRef } from "react";
import { notificationSettingsStore } from "@/components/account/notification-settings";
import { inboxOpenStore } from "@/components/chat/inbox/inbox-store";
import { feesOpenStore } from "@/lib/fees/client";
import { authFlowStore, activeRequestStore, composingStore, requestsStore, sessionStore, showRequestsListStore } from "@/lib/auth/client";
import { mapSelectedRequest, setMapMode } from "@/lib/feed/map-requests";
import { deepLinkNext, parsePerformerLink, performerLinkStep, requestLinkStep } from "@/lib/map/deep-link";
import { startProposeWork } from "@/lib/map/performer-link";
import { profileEditorStore, profileStore } from "@/lib/profile/client";
import { offersCollapsedStore, offersViewStore } from "@/lib/requests/offers";
import { feedCollapsedStore } from "@/lib/requests/side-panel";
import { useStore } from "@/lib/store";

/**
 * Відкриваємо стрічку (`work`) або певний запит (`request:<id>`). Без опублікованого профілю один раз показуємо його
 * редактор. Для посилання на конкретний запит чекаємо публікації, щоб відкрити саме цей запит.
 */
const openFeedLink = (id: string | null, profile: Parameters<typeof requestLinkStep>[0], editorAsked: { current: boolean }): boolean => {
  const step = requestLinkStep(profile);
  if (step === "wait") return false;
  if (step === "create-profile" && !editorAsked.current) {
    editorAsked.current = true;
    profileEditorStore.set(true);
  }
  if (step === "create-profile") return id === null;
  setMapMode("requests");
  mapSelectedRequest.set(id);
  feedCollapsedStore.set(false);
  return true;
};

/**
 * `performer:<id>` для того, хто вже увійшов. `false`: запити ще вантажаться, чекаємо. Невалідний id просто відкидаємо.
 */
const openPerformerLink = (id: string, requests: { status: string }[] | null): boolean => {
  const performerId = parsePerformerLink(id);
  const step = performerLinkStep({ requests });
  if (step === "wait") return false;
  if (performerId) void startProposeWork(performerId, step);
  return true;
};

/**
 * `offers:<id>` відкриває пропозиції на мій запит; `renew:<id>` («Ще актуально?») відкриває «Мої запити» на цьому запиті, де стоїть питання.
 * Чужого чи зниклого запиту просто немає.
 */
const openOwnRequestLink = (kind: "offers" | "renew", id: string, requests: { id: string }[]) => {
  if (!requests.some((request) => request.id === id)) return;
  activeRequestStore.set(id);
  if (kind === "offers") {
    offersViewStore.set({ kind: "list" });
    offersCollapsedStore.set(false);
    return;
  }
  composingStore.set(false);
  showRequestsListStore.set(true);
};

/**
 * Посилання з інших сторінок і Telegram ведуть на `/?open=…`: відкриваємо потрібну панель і
 * прибираємо параметр з адреси.
 *
 *   compose         поле нового запиту, доступне гостю
 *   work            стрічка запитів або редактор профілю виконавця
 *   edit-profile    редактор свого профілю виконавця (кнопка на власній сторінці /p/<id>)
 *   settings        налаштування сповіщень
 *   fees            «Комісія платформи» (сюди ведуть нагадування про комісію)
 *   inbox           «Повідомлення»
 *   chat:<id>       розмова
 *   offers:<id>     пропозиції на мій запит
 *   renew:<id>      «Ще актуально?» на моєму запиті (Мої запити, запит стає активним)
 *   request:<id>    запит у стрічці виконавця
 *   performer:<id>  «Запропонувати роботу» виконавцю (id виду me-…); сюди веде кнопка на сторінці профілю /p/<id>
 *
 * Для захищених дій гостя спершу ведемо у вхід (вхід через Google повертає на те саме посилання).
 * Хто увійшов без опублікованого профілю виконавця, для `request:` бачить редактор профілю, а запит відкривається
 * після публікації профілю. Сюди ж ведуть кнопка «Відгукнутися» зі сторінки запиту /zapyt/<id> і кнопка в Telegram-каналі.
 */
export const DeepLinkSync = () => {
  const session = useStore(sessionStore);
  const requests = useStore(requestsStore);
  const profile = useStore(profileStore);
  const pending = useRef<string | null>(null);
  const editorAsked = useRef(false);
  const published = profile.status === "ready" && Boolean(profile.profile?.published);

  // Один раз читаємо адресу й забуваємо параметр.
  useEffect(() => {
    const url = new URL(window.location.href);
    const open = url.searchParams.get("open");
    if (!open) return;
    url.searchParams.delete("open");
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
    if (open === "compose") {
      showRequestsListStore.set(false);
      composingStore.set(true);
      setMapMode("performers");
      return;
    }
    pending.current = open;
  }, []);

  useEffect(() => {
    const open = pending.current;
    if (!open || session.status === "loading") return;
    if (session.status === "guest") {
      authFlowStore.set({ mode: "login", next: deepLinkNext(open) });
      return;
    }
    const [kind, id = ""] = open.split(/:(.*)/s);

    switch (kind) {
      case "settings":
        notificationSettingsStore.set(true);
        break;
      case "fees":
        feesOpenStore.set(true);
        break;
      case "inbox":
        inboxOpenStore.set({ conversationId: null });
        break;
      case "chat":
        inboxOpenStore.set({ conversationId: id });
        break;
      case "offers":
      case "renew":
        // Дані запитів ще вантажаться: чекаємо, щоб не відкрити панель порожньою.
        if (requests === null) return;
        openOwnRequestLink(kind, id, requests);
        break;
      case "performer":
        if (!openPerformerLink(id, requests)) return;
        break;
      case "edit-profile":
        // Редактор сам чекає, поки профіль завантажиться (ProfileEditorHost).
        profileEditorStore.set(true);
        break;
      case "work":
        if (open === "work" && !openFeedLink(null, { status: profile.status, published }, editorAsked)) return;
        break;
      case "request":
        if (!openFeedLink(id, { status: profile.status, published }, editorAsked)) return;
        break;
    }
    pending.current = null;
  }, [session.status, requests, profile.status, published]);

  return null;
};
