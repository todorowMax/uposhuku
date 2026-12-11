// lib/maplibre/edge-tint.ts
//
// Колір смуг Safari під статус-баром і під панеллю браузера. Safari 26 не читає theme-color, а фарбує ці смуги кольором
// фіксованого елемента біля краю, тож біля верхнього й нижнього краю стоять тонкі смужки (`.edge-tint` у base.css).
// Тут вирішуємо, що зараз біля краю мапи: космос (глобус далеко) чи сама мапа (наблизили), і пишемо це в
// `<html data-edge-top data-edge-bottom>`. Колір кожного стану задає CSS.

import type { Map as MapLibreMap } from "maplibre-gl";
import { Point } from "maplibre-gl";

export type EdgeTint = "space" | "map";

/** Точки на краю, які перевіряємо: ліворуч, по центру й праворуч (частки ширини). */
const EDGE_SAMPLES = [0.15, 0.5, 0.85] as const;

/** Космос, якщо більшість точок краю поза поверхнею Землі. */
export const edgeTint = (onSurface: readonly boolean[]): EdgeTint =>
  onSurface.filter((hit) => !hit).length * 2 > onSurface.length ? "space" : "map";

/** Луч із камери крізь піксель полотна: у глобусі `isPointOnMapSurface` перевіряє, чи влучає він у Землю. Метод
 *  внутрішній (@internal), тож у разі зміни MapLibre тут лишається «мапа» біля краю, а не помилка. */
const sampleEdge = (map: MapLibreMap, y: number): EdgeTint => {
  const transform = map._camera?.transform;
  if (typeof transform?.isPointOnMapSurface !== "function") return "map";
  return edgeTint(EDGE_SAMPLES.map((share) => transform.isPointOnMapSurface(new Point(transform.width * share, y))));
};

/**
 * Стежить за мапою й оновлює атрибути на `<html>`. Шар мапи стоїть від самого верху екрана на всю велику висоту
 * (`.map-layer`), тож верхній і нижній рядки полотна і є краями екрана. Повертає функцію відписки.
 */
export const trackEdgeTint = (map: MapLibreMap): (() => void) => {
  const root = document.documentElement;
  let frame = 0;
  const update = () => {
    frame = 0;
    const height = map._camera?.transform.height;
    if (!height) return;
    const top = sampleEdge(map, 1);
    const bottom = sampleEdge(map, height - 1);
    if (root.dataset.edgeTop !== top) root.dataset.edgeTop = top;
    if (root.dataset.edgeBottom !== bottom) root.dataset.edgeBottom = bottom;
  };
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(update);
  };
  map.on("move", schedule);
  map.on("resize", schedule);
  schedule();
  return () => {
    cancelAnimationFrame(frame);
    map.off("move", schedule);
    map.off("resize", schedule);
    delete root.dataset.edgeTop;
    delete root.dataset.edgeBottom;
  };
};
