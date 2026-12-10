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
  if (onMap <= 0 && total <= 0) return null;
  const all = Math.max(total, onMap);
  const hidden = all - onMap;
  const share = all > 0 ? onMap / all : 1;
  const lead = matching === null ? "" : `Підходять ${matching} · `;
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
