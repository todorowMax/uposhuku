import { createStore, useStore } from "@/lib/store";
import { NO_PORTRAIT, withAvailablePortrait, withPortrait } from "./portrait";
import type { OffMapTag } from "./coverage";
import type { Performer } from "./types";

type PerformerData = { performers: Performer[]; total: number; offMapTags: OffMapTag[] };

export type PerformerSnapshot = PerformerData & {
  status: "loading" | "ready" | "refreshing" | "error" | "stale";
  hasResult: boolean;
};

const PORTRAIT_BATCH_MS = 60;
let real: Performer[] = [];
let mine: Performer | null = null;
/** Кеш краю може ще містити зняту картку. */
let hiddenId: string | null = null;
let requestVersion = 0;
let listVersion = 0;

const merged = () => {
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

export const performerSnapshotStore = createStore<PerformerSnapshot>({
  performers: [], total: 0, offMapTags: [], status: "loading", hasResult: false,
});

const publishPeople = () => performerSnapshotStore.set({ ...performerSnapshotStore.get(), performers: merged() });

export const getPerformers = () => performerSnapshotStore.get().performers;
export const usePerformerSnapshot = () => useStore(performerSnapshotStore);
export const usePerformers = () => usePerformerSnapshot().performers;

const setSnapshot = ({ performers, total, offMapTags }: PerformerData) => {
  real = [...new Map(performers.map((person) => [person.id, person])).values()];
  const version = ++listVersion;
  performerSnapshotStore.set({ performers: merged(), total, offMapTags, status: "ready", hasResult: true });
  return version;
};

export const setRealPerformers = (performers: Performer[]) => {
  const { total, offMapTags } = performerSnapshotStore.get();
  setSnapshot({ performers, total, offMapTags });
};

/** Свій профіль на карті (або прибрати, якщо null). */
export const setMyPerformer = (next: Performer | null) => {
  if (next) hiddenId = null;
  else if (mine) hiddenId = mine.id;
  mine = next;
  publishPeople();
};

/** Змінити свого виконавця на місці, напр. рівень після оплати. */
export const updateMyPerformer = (patch: Partial<Performer>) => {
  if (!mine) return;
  mine = { ...mine, ...patch };
  publishPeople();
};

const loadPortraits = (version: number) => {
  const decoded = new Map<string, number>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const flush = () => {
    timer = undefined;
    if (version !== listVersion) return;
    real = real.map((person) => {
      const avatarIndex = decoded.get(person.id);
      return avatarIndex === undefined ? person : { ...person, avatarIndex };
    });
    decoded.clear();
    publishPeople();
  };
  for (const person of real) {
    if (person.avatarIndex !== NO_PORTRAIT) continue;
    void withPortrait(person).then(({ avatarIndex }) => {
      if (avatarIndex === NO_PORTRAIT || version !== listVersion) return;
      decoded.set(person.id, avatarIndex);
      timer ??= setTimeout(flush, PORTRAIT_BATCH_MS);
    });
  }
};

export const loadRealPerformers = async () => {
  const version = ++requestVersion;
  const previous = performerSnapshotStore.get();
  performerSnapshotStore.set({ ...previous, status: previous.hasResult ? "refreshing" : "loading" });
  try {
    const response = await fetch("/api/map/performers", { cache: "no-store" });
    if (!response.ok) throw new Error("Performers request failed");
    const { performers, total = 0, offMapTags = [] } = (await response.json()) as Partial<PerformerData>;
    if (!Array.isArray(performers)) throw new Error("Performers response is missing profiles");
    if (version !== requestVersion) return;
    const committed = setSnapshot({ performers: performers.map(withAvailablePortrait), total, offMapTags });
    loadPortraits(committed);
  } catch {
    if (version !== requestVersion) return;
    const current = performerSnapshotStore.get();
    performerSnapshotStore.set({ ...current, status: current.hasResult ? "stale" : "error" });
  }
};
