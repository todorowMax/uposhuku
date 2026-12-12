// lib/map/performers.ts
//
// Хто зараз на карті: виконавці з /api/map/performers (профіль опубліковано й
// розміщення оплачено) і, якщо людина опублікувала профіль, вона сама. Карта,
// фільтри й картки читають звідси: свій профіль з'являється без перезавантаження.

import { createStore, useStore } from "@/lib/store";
import { withPortrait } from "./portrait";
import type { OffMapTag } from "./coverage";
import type { Performer } from "./types";

let real: Performer[] = [];
let mine: Performer | null = null;
/** Кеш краю (до 20 с) може ще містити мою знятую з публікації картку: ховаємо її, поки сервер не оновиться. */
let hiddenId: string | null = null;

const merged = () => {
  // Себе не дублюємо: сервер віддає й мій профіль, а «mine» у мене свій, але цифри беремо серверні.
  const published = mine && real.find((person) => person.id === mine?.id);
  const own = mine ? {
    ...mine,
    stats: published?.stats ?? mine.stats,
    mapPriority: published?.mapPriority,
    placementTotal: published?.placementTotal,
  } : null;
  const others = real.filter((person) => person.id !== own?.id && person.id !== hiddenId);
  return [...others, ...(own ? [own] : [])];
};

export const performersStore = createStore<Performer[]>([]);

/** Скільки спеціалістів опубліковано всього (0 — ще не знаємо): карта показує лише з розміщенням. */
export const specialistsTotalStore = createStore(0);

/** Теги опублікованих без розміщення на карті (топ за числом людей): для вікна рядка «На карті N із M». */
export const offMapTagsStore = createStore<OffMapTag[]>([]);

export const getPerformers = () => performersStore.get();
export const usePerformers = () => useStore(performersStore);

/** Справжні виконавці з сервера. */
export const setRealPerformers = (list: Performer[]) => {
  real = list;
  performersStore.set(merged());
};

/** Свій профіль на карті (або прибрати, якщо null). */
export const setMyPerformer = (next: Performer | null) => {
  if (next) hiddenId = null;
  else if (mine) hiddenId = mine.id;
  mine = next;
  performersStore.set(merged());
};

/** Змінити свого виконавця на місці, напр. рівень після оплати. */
export const updateMyPerformer = (patch: Partial<Performer>) => {
  if (mine) mine = { ...mine, ...patch };
  performersStore.set(merged());
};

export const loadRealPerformers = async () => {
  try {
    const response = await fetch("/api/map/performers", { cache: "no-store" });
    if (!response.ok) return;
    const { performers, total, offMapTags } = (await response.json()) as { performers: Performer[]; total?: number; offMapTags?: OffMapTag[] };
    specialistsTotalStore.set(total ?? 0);
    offMapTagsStore.set(offMapTags ?? []);
    setRealPerformers(await Promise.all(performers.map(withPortrait)));
  } catch {
    // Без мережі лишаються демо.
  }
};
