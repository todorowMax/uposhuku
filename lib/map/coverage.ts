// lib/map/coverage.ts
//
// Підпис під фільтрами карти: скільки спеціалістів на карті й скільки їх усього. Люди без платного розміщення
// (рівень 1) на карті не видні, і без цього підпису здається, що на сервісі лише ті, кого видно.
// Чиста логіка без вікна: числа дають сховища карти, тут лише слова й множина.

import { pluralUk } from "./short-card";

export type Coverage = {
  /** Скільки спеціалістів на карті зараз (без фільтрів). */
  onMap: number;
  /** Скільки спеціалістів опубліковано всього; 0 — ще не знаємо. */
  total: number;
  /** Скільки підходить під увімкнені фільтри; null — фільтрів немає. */
  matching: number | null;
};

export type CoverageLabel = {
  /** Головний рядок, напр. «На карті 6 із 25 спеціалістів». */
  text: string;
  /** Скільки поза картою; 0 — усі на карті. */
  hidden: number;
  /** Частка тих, хто на карті, 0..1: для смужки. */
  share: number;
};

const SPECIALISTS = ["спеціаліст", "спеціалісти", "спеціалістів"] as const;
const OF_SPECIALISTS = ["спеціаліста", "спеціалістів", "спеціалістів"] as const;

/** Для слова після «із»: «із 1 спеціаліста», «із 25 спеціалістів». */
const ofLabel = (count: number) => pluralUk(count, OF_SPECIALISTS).slice(String(count).length + 1);

export const coverageLabel = ({ onMap, total, matching }: Coverage): CoverageLabel | null => {
  if (onMap <= 0 && total <= 0 && matching === null) return null;
  const all = Math.max(total, onMap);
  const hidden = all - onMap;
  const share = all > 0 ? onMap / all : 1;
  const lead = matching === null ? "" : `Підходять ${matching} · `;
  if (matching === 0) return { text: "За цими умовами на карті немає збігів", hidden, share };
  const text = hidden === 0 ? `${lead}${matching === null ? "" : "на карті "}${pluralUk(onMap, SPECIALISTS)}${matching === null ? " на карті" : ""}` : `${lead}${matching === null ? "На" : "на"} карті ${onMap} із ${all} ${ofLabel(all)}`;
  return { text, hidden, share };
};

/** Мінімальна частка кожної половини смужки: менша, ніж на 1 із 120, лишилась би невидимою. */
const MIN_PART = 0.06;

/**
 * Частка синьої половини смужки, 0..1. Поки є й ті, й ті, обидві половини лишаються видимими;
 * усі на карті — вся смужка синя.
 */
export const coverageSplit = (share: number): number => {
  if (share >= 1) return 1;
  if (share <= 0) return 0;
  return Math.min(1 - MIN_PART, Math.max(MIN_PART, share));
};

export type OffMapTag = { id: string; label: string; count: number };

/** Скільки тегів показуємо у вікні рядка. */
export const OFF_MAP_TAGS_LIMIT = 12;

/**
 * Теги людей без розміщення на карті: скільки людей назвало кожен тег. Одну людину рахуємо раз, навіть якщо тег
 * повторено; порядок: більше людей, далі за назвою. Імен і id тут немає, лише тег і число.
 */
export const offMapTags = (people: readonly (readonly string[])[], labelOf: (id: string) => string, limit = OFF_MAP_TAGS_LIMIT): OffMapTag[] => {
  const counts = new Map<string, number>();
  for (const person of people) for (const id of new Set(person)) counts.set(id, (counts.get(id) ?? 0) + 1);
  return [...counts]
    .map(([id, count]) => ({ id, label: labelOf(id), count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "uk"))
    .slice(0, Math.max(0, limit));
};

export type CoverageDetails = {
  /** Що означає «на карті». */
  onMapNote: string;
  /** Скільки поза картою, словами; null — усі на карті. */
  offMapNote: string | null;
  /** Заголовок над тегами; null — тегів немає, блок не малюємо. */
  tagsTitle: string | null;
};

const REGISTERED = ["спеціаліст", "спеціалісти", "спеціалістів"] as const;

/** Тексти вікна рядка: що значить смужка, скільки людей поза картою і чим вони займаються. */
export const coverageDetails = ({ onMap, hidden, tags }: { onMap: number; hidden: number; tags: number }): CoverageDetails => {
  const bar = hidden > 0 && onMap > 0 ? " Синя частина смужки показує їх, сіра решту." : "";
  return {
    onMapNote:
      onMap > 0
        ? `На карті показано спеціалістів, які опублікували профіль і вказали розміщення.${bar}`
        : "Спеціалістів із розміщенням на карті поки немає.",
    offMapNote: hidden > 0 ? `На платформі є ще ${pluralUk(hidden, REGISTERED)} з опублікованим профілем, але без розміщення на карті.` : null,
    tagsTitle: hidden > 0 && tags > 0 ? "Чим вони себе описали" : null,
  };
};
