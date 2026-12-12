"use client";

// Поле цілого числа: звичайний текстовий ввід з цифровою клавіатурою і дві свої кнопки «−» і «+» праворуч.
// Нативний `type="number"` не беремо: його стрілки в Safari міняють значення без фокуса, і зміна губилася.
// Значення тримає батько; поле лише віддає набраний рядок (тільки цифри) і крок кнопок.
// Стилі: .ui-number-field-* у app/styles/placement.css.

import type { ComponentProps } from "react";
import { Minus, Plus } from "lucide-react";
import { cn } from "@/lib/utils";

export namespace NumberFieldTypes {
  export type Props = Omit<ComponentProps<"input">, "value" | "onChange" | "type" | "inputMode"> & {
    value: string;
    /** Набраний рядок, лише цифри. */
    onValueChange: (value: string) => void;
    /** Крок кнопок: −1 або +1. */
    onStep: (delta: -1 | 1) => void;
    canDecrement: boolean;
    canIncrement: boolean;
    decrementLabel: string;
    incrementLabel: string;
  };
}

const NumberField = ({
  className, value, onValueChange, onStep, canDecrement, canIncrement, decrementLabel, incrementLabel, onKeyDown, ...props
}: NumberFieldTypes.Props) => (
  <div data-slot="number-field" className={cn("ui-number-field", className)}>
    <input
      type="text"
      inputMode="numeric"
      pattern="[0-9]*"
      autoComplete="off"
      className="ui-number-field-input"
      value={value}
      onChange={(event) => onValueChange(event.target.value.replace(/\D/g, ""))}
      onKeyDown={(event) => {
        if (event.key === "ArrowUp" && canIncrement) { event.preventDefault(); onStep(1); }
        if (event.key === "ArrowDown" && canDecrement) { event.preventDefault(); onStep(-1); }
        onKeyDown?.(event);
      }}
      {...props}
    />
    <div className="ui-number-field-steps">
      <button type="button" className="ui-number-field-step" aria-label={decrementLabel} disabled={!canDecrement} onClick={() => onStep(-1)}>
        <Minus className="size-4" aria-hidden="true" />
      </button>
      <button type="button" className="ui-number-field-step" aria-label={incrementLabel} disabled={!canIncrement} onClick={() => onStep(1)}>
        <Plus className="size-4" aria-hidden="true" />
      </button>
    </div>
  </div>
);

export { NumberField };
