"use client";

// Затемнення екрана навколо поля, до якого прив'язана підказка: прозорий прямокутник і тінь завтовшки з екран.
// Лише картинка (події пропускає): карта й поле лишаються робочими, закриття веде сама підказка.

import { useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";

/** Скільки повітря лишаємо навколо поля. */
const PAD = 8;

type Box = { top: number; left: number; width: number; height: number };

export namespace FirstStepsSpotlightTypes {
  export type Props = {
    /** Поле, яке лишається світлим; null — затемнення немає. */
    target: HTMLElement | null;
  };
}

export const FirstStepsSpotlight = ({
  target,
}: FirstStepsSpotlightTypes.Props) => {
  const [box, setBox] = useState<Box | null>(null);

  useLayoutEffect(() => {
    if (!target) return;
    const measure = () => {
      const rect = target.getBoundingClientRect();
      setBox({
        top: rect.top - PAD,
        left: rect.left - PAD,
        width: rect.width + PAD * 2,
        height: rect.height + PAD * 2,
      });
    };
    const frame = requestAnimationFrame(measure);
    const observer = new ResizeObserver(measure);
    observer.observe(target);
    window.addEventListener("resize", measure);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [target]);

  if (!target || !box) return null;
  return createPortal(
    <div aria-hidden className="first-steps-spotlight" style={box} />,
    document.body,
  );
};
