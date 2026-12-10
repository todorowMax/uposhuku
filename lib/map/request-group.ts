// lib/map/request-group.ts
//
// Кластер запитів на карті: які запити в ньому лежать і як їх підписати у списку. Чиста логіка без вікна.
// Вибір іде з того самого списку, що живить джерело `requests-map` (після фільтрів), тож число в заголовку
// списку збігається з числом на кластері.

import type { MapRequest } from "@/lib/feed/types";

/** Запити кластера в порядку листків; невідомі `rid` і повтори пропускаємо. */
export const pickRequestsByRid = (items: readonly MapRequest[], rids: readonly (string | undefined)[]): MapRequest[] => {
  const byId = new Map(items.map((item) => [item.id, item]));
  const seen = new Set<string>();
  const picked: MapRequest[] = [];
  for (const rid of rids) {
    if (!rid || seen.has(rid)) continue;
    seen.add(rid);
    const item = byId.get(rid);
    if (item) picked.push(item);
  }
  return picked;
};

/** Назва рядка: власний запит підписаний «Ваш запит», чужий — містом. */
export const requestRowTitle = (request: Pick<MapRequest, "own" | "place">) => (request.own ? "Ваш запит" : request.place || "Запит");

/** Другий рядок: бюджет, потім початок тексту, коротко. */
export const requestRowMeta = (request: Pick<MapRequest, "budget" | "text">, limit = 80) => {
  const text = request.text.replace(/\s+/g, " ").trim();
  const head = text.length > limit ? `${text.slice(0, limit - 1).trimEnd()}…` : text;
  return [request.budget, head].filter(Boolean).join(" · ");
};
