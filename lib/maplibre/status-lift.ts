// lib/maplibre/status-lift.ts
//
// Мапа під статус-баром Safari 26 при наближенні. Без прокрутки Safari заливає смугу під годинником суцільним кольором
// (у нас темна смужка `--deep`, base.css), а коли сторінка прокручена (scrollY > 0), робить статус-бар прозорим і показує
// під ним сторінку, що вище видимої області. Тому:
// - шар мапи завжди починається на `--status-reserve` вище за верх вікна (base.css), і ця частина полотна вже намальована;
// - коли біля верхнього краю мапа, а не космос, прокручуємо сторінку кодом на `--status-reserve` і зсуваємо `main` униз на
//   ту саму величину (`--page-lift`): поле запиту, кнопки й панелі стоять на місці, мапа теж, лише статус-бар стає прозорим;
// - коли біля верху знову космос, повертаємо прокрутку й зсув до 0, і темна смужка повертається.
// Запас `--status-reserve` ненульовий лише в Safari на iOS (tokens.css); деінде модуль нічого не робить.

import type { Map as MapLibreMap } from "maplibre-gl";
import { Point } from "maplibre-gl";

/** Точки рядка полотна, які перевіряємо: від краю до краю (частки ширини). */
const SAMPLES = [0, 0.25, 0.5, 0.75, 1] as const;

/**
 * Чи має бути сторінка піднята. Піднімаємо, коли верхній рядок полотна весь на Землі; опускаємо, коли космос з'явився
 * трохи нижче (рядок `drop`): між рядками запас, щоб на межі статус-бар не блимав.
 */
export const nextLift = (lifted: boolean, top: readonly boolean[], drop: readonly boolean[]) =>
  lifted ? drop.every(Boolean) : top.every(Boolean);

/** Луч із камери крізь рядок полотна: у глобусі `isPointOnMapSurface` перевіряє, чи влучає він у Землю. Метод внутрішній
 *  (@internal); якщо його не стане, вважаємо, що там космос, і сторінка лишається як без цього модуля. */
const sampleRow = (map: MapLibreMap, y: number): boolean[] => {
  const transform = map._camera?.transform;
  if (typeof transform?.isPointOnMapSurface !== "function") return [false];
  const right = transform.width - 1;
  return SAMPLES.map((share) => transform.isPointOnMapSurface(new Point(right * share, y)));
};

const isEditable = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));

/** Стежить за мапою й піднімає або опускає сторінку. Повертає функцію відписки. */
export const trackStatusLift = (map: MapLibreMap): (() => void) => {
  const root = document.documentElement;
  // Встановлений на головний екран сайт (PWA) має свій статус-бар: прокрутка там нічого не дає.
  const standalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  let lifted = false;
  let typing = isEditable(document.activeElement);
  let frame = 0;

  const reserve = () => Number.parseFloat(getComputedStyle(root).getPropertyValue("--status-reserve")) || 0;

  // Зсув і прокрутка в одному завданні: браузер малює вже узгоджений стан, без кадру зі з'їханим полем запиту.
  const apply = (next: boolean, amount: number) => {
    if (next === lifted) return;
    lifted = next;
    if (next) {
      root.style.setProperty("--page-lift", `${amount}px`);
      root.dataset.statusLift = "";
      window.scrollTo(0, amount);
    } else {
      root.style.removeProperty("--page-lift");
      delete root.dataset.statusLift;
      window.scrollTo(0, 0);
    }
  };

  const update = () => {
    frame = 0;
    const amount = reserve();
    const height = map._camera?.transform.height;
    if (!amount || standalone || typing || !height) {
      apply(false, 0);
      return;
    }
    apply(nextLift(lifted, sampleRow(map, 0), sampleRow(map, Math.round(amount / 6))), amount);
  };
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(update);
  };

  // Сторінку прокрутив сам Safari (поле вводу, поворот екрана): зсув іде слідом, щоб вміст не з'їхав.
  const onScroll = () => {
    if (lifted) root.style.setProperty("--page-lift", `${Math.round(window.scrollY)}px`);
  };
  // Поки відкрита клавіатура, сторінку не чіпаємо: Safari сам підводить поле вводу.
  const onFocus = (event: FocusEvent) => {
    typing = isEditable(event.target);
    if (typing) apply(false, 0);
    else schedule();
  };
  const onBlur = (event: FocusEvent) => {
    if (!isEditable(event.relatedTarget)) {
      typing = false;
      schedule();
    }
  };

  map.on("move", schedule);
  map.on("resize", schedule);
  window.addEventListener("scroll", onScroll, { passive: true });
  document.addEventListener("focusin", onFocus);
  document.addEventListener("focusout", onBlur);
  schedule();
  return () => {
    cancelAnimationFrame(frame);
    map.off("move", schedule);
    map.off("resize", schedule);
    window.removeEventListener("scroll", onScroll);
    document.removeEventListener("focusin", onFocus);
    document.removeEventListener("focusout", onBlur);
    apply(false, 0);
  };
};
