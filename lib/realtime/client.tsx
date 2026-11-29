"use client";

// lib/realtime/client.tsx
//
// Реальний час у браузері. Два сокети: `global` (публічні події) завжди і `me`
// (особисті) для того, хто увійшов. Подія лише каже «щось змінилось», а дані
// кожен екран перечитує своїм API. Опитування лишається запасним: поки сокети
// живі, воно рідкісне, а впав сокет (або його немає, як у локальному next dev),
// повертається звичайна частота.

import { useEffect, useState } from "react";
import { sessionStore } from "@/lib/auth/client";
import { createStore, useStore } from "@/lib/store";
import type { RealtimeEvent, RealtimeType } from "./types";

type Handler = (event: RealtimeEvent) => void;

const handlers = new Set<Handler>();
/** Усі потрібні сокети зараз відкриті. */
export const realtimeConnected = createStore(false);

export const onRealtime = (handler: Handler) => {
  handlers.add(handler);
  return () => {
    handlers.delete(handler);
  };
};

/** Розмова → до коли показувати «друкує» (мс від епохи). */
const typingStore = createStore<Record<string, number>>({});
const TYPING_SHOWN_MS = 4500;

const dispatch = (event: RealtimeEvent) => {
  if (event.t === "typing" && event.conversationId) {
    typingStore.set({ ...typingStore.get(), [event.conversationId]: Date.now() + TYPING_SHOWN_MS });
  } else if (event.t === "message" && event.conversationId && typingStore.get()[event.conversationId]) {
    // Повідомлення прийшло: «друкує» більше не потрібне.
    typingStore.set({ ...typingStore.get(), [event.conversationId]: 0 });
  }
  for (const handler of [...handlers]) handler(event);
};

/** Співрозмовник зараз набирає повідомлення в цій розмові. */
export const useTyping = (conversationId: string | null | undefined): boolean => {
  const all = useStore(typingStore);
  const [, tick] = useState(0);
  const until = conversationId ? (all[conversationId] ?? 0) : 0;
  useEffect(() => {
    const left = until - Date.now();
    if (left <= 0) return;
    const timer = window.setTimeout(() => tick((value) => value + 1), left + 50);
    return () => window.clearTimeout(timer);
  }, [until]);
  return until > Date.now();
};

/** Після (пере)підключення: невідомо, що пропущено, тож кожен екран перечитує своє. */
const refreshEverything = () => {
  dispatch({ t: "message", conversationId: "" });
  dispatch({ t: "deal", requestId: "" });
  dispatch({ t: "offer", requestId: "" });
  dispatch({ t: "feed" });
  dispatch({ t: "map" });
};

/** Особистий сокет: через нього йдуть пульс присутності й «друкує». */
let personal: WebSocket | null = null;

const sendPersonal = (message: object) => {
  if (personal && personal.readyState === WebSocket.OPEN) personal.send(JSON.stringify(message));
};

const lastTyping = new Map<string, number>();
const TYPING_SEND_GAP = 2500;

/** Скажіть другій стороні, що ми набираємо; не частіше, ніж раз на 2,5 с на розмову. */
export const notifyTyping = (conversationId: string | null | undefined) => {
  if (!conversationId) return;
  const now = Date.now();
  if (now - (lastTyping.get(conversationId) ?? 0) < TYPING_SEND_GAP) return;
  lastTyping.set(conversationId, now);
  sendPersonal({ t: "typing", c: conversationId });
};

const PING_MS = 25_000;
/** Пульс присутності: DO оновлює `last_seen`, поки вкладка жива. */
const BEAT_MS = 60_000;
const FAST_RETRIES = 5;

interface Channel {
  close: () => void;
  reconnectNow: () => void;
}

const openChannel = (path: string, onState: (open: boolean) => void, personalChannel = false): Channel => {
  let socket: WebSocket | null = null;
  let retries = 0;
  let retryTimer = 0;
  let pingTimer = 0;
  let beatTimer = 0;
  let closed = false;

  const connect = () => {
    window.clearTimeout(retryTimer);
    if (closed || (socket && socket.readyState <= WebSocket.OPEN)) return;
    let ws: WebSocket;
    try {
      ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}${path}`);
    } catch {
      return;
    }
    socket = ws;
    ws.onopen = () => {
      retries = 0;
      onState(true);
      refreshEverything();
      pingTimer = window.setInterval(() => ws.readyState === WebSocket.OPEN && ws.send("ping"), PING_MS);
      if (personalChannel) {
        personal = ws;
        beatTimer = window.setInterval(() => ws.readyState === WebSocket.OPEN && ws.send('{"t":"hb"}'), BEAT_MS);
      }
    };
    ws.onmessage = (message) => {
      if (closed || message.data === "pong") return;
      try {
        dispatch(JSON.parse(String(message.data)) as RealtimeEvent);
      } catch {
        // Не наша подія: ігноруємо.
      }
    };
    ws.onclose = () => {
      window.clearInterval(pingTimer);
      window.clearInterval(beatTimer);
      if (personal === ws) personal = null;
      onState(false);
      socket = null;
      if (closed) return;
      // Спершу швидкі повтори, далі рідко: без сокетів (локальний dev) не засмічуємо консоль.
      retryTimer = window.setTimeout(connect, retries >= FAST_RETRIES ? 300_000 : Math.min(30_000, 1000 * 2 ** retries));
      retries += 1;
    };
    ws.onerror = () => ws.close();
  };

  connect();
  return {
    close: () => {
      closed = true;
      window.clearTimeout(retryTimer);
      window.clearInterval(pingTimer);
      window.clearInterval(beatTimer);
      socket?.close();
    },
    // Вкладка знову видима: не чекаємо таймера, якщо сокет упав.
    reconnectNow: () => {
      if (!socket) {
        retries = 0;
        connect();
      }
    },
  };
};

/** Підключає сокети. Монтується один раз у layout. */
export const RealtimeSync = () => {
  const session = useStore(sessionStore);
  const userId = session.status === "user" ? session.user.id : undefined;

  useEffect(() => {
    const open = new Set<string>();
    const wanted = userId ? 2 : 1;
    const track = (name: string) => (isOpen: boolean) => {
      if (isOpen) open.add(name);
      else open.delete(name);
      realtimeConnected.set(open.size >= wanted);
    };
    const channels = [openChannel("/api/realtime/global", track("global")), ...(userId ? [openChannel("/api/realtime/me", track("me"), true)] : [])];
    const onVisible = () => {
      if (!document.hidden) channels.forEach((channel) => channel.reconnectNow());
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      channels.forEach((channel) => channel.close());
      realtimeConnected.set(false);
    };
  }, [userId]);

  return null;
};

/** Звичайна затримка між подією й перечитуванням: зливає серію подій в одну. */
const DEBOUNCE_MS = 120;
/** Подія `feed` приходить усім виконавцям водночас: кожен перечитує через випадковий час до цієї межі. */
export const FEED_JITTER_MS = 5000;

/** Скільки чекати після події, перш ніж перечитувати. `random` підставляють у тестах. */
export const eventDelay = (type: RealtimeType, random: () => number = Math.random): number => (type === "feed" ? Math.floor(random() * FEED_JITTER_MS) : DEBOUNCE_MS);

/**
 * Реагує на події потрібних типів: `run` викликається після `eventDelay` (серія подій зливається
 * в один виклик). Для `feed` затримка випадкова 0-5 с, щоб публікація запиту не будила всіх разом.
 * Повертає функцію зупинки.
 */
export const onRealtimeEvent = (types: RealtimeType[], run: () => void): (() => void) => {
  let timer = 0;
  const off = onRealtime((event) => {
    if (!types.includes(event.t)) return;
    window.clearTimeout(timer);
    timer = window.setTimeout(run, eventDelay(event.t));
  });
  return () => {
    window.clearTimeout(timer);
    off();
  };
};

/**
 * Опитування, яке оживає від подій. Звичайно кожні `ms`, а поки сокети живі,
 * вісім разів рідше (запасний шлях). Подія потрібного типу запускає `run`
 * (див. `onRealtimeEvent`). Повертає функцію зупинки.
 */
export const startPolling = (run: () => void, ms: number, types: RealtimeType[]): (() => void) => {
  let timer = 0;
  const schedule = () => {
    timer = window.setTimeout(() => {
      run();
      schedule();
    }, realtimeConnected.get() ? Math.max(ms * 8, 20_000) : ms);
  };
  schedule();
  const off = onRealtimeEvent(types, run);
  return () => {
    window.clearTimeout(timer);
    off();
  };
};
