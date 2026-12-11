"use client";

// shadcn/ui Slider (Radix), закастомлений під наш дизайн: тонка доріжка, заливка брендовим кольором, великий
// круглий хвостик для пальця. Стилі: .ui-slider-* у app/styles/placement.css. Клавіатура: стрілки, Home, End.

import type { ComponentProps } from "react";
import { Slider as SliderPrimitive } from "radix-ui";
import { cn } from "@/lib/utils";

export namespace SliderTypes {
  export type Props = Omit<ComponentProps<typeof SliderPrimitive.Root>, "value" | "defaultValue" | "onValueChange" | "onValueCommit"> & {
    value: number;
    onValueChange: (value: number) => void;
    onValueCommit?: (value: number) => void;
    label: string;
  };
}

const Slider = ({ className, value, onValueChange, onValueCommit, label, ...props }: SliderTypes.Props) => (
  <SliderPrimitive.Root
    data-slot="slider"
    className={cn("ui-slider", className)}
    value={[value]}
    onValueChange={([next]) => onValueChange(next)}
    onValueCommit={onValueCommit ? ([next]) => onValueCommit(next) : undefined}
    {...props}
  >
    <SliderPrimitive.Track className="ui-slider-track">
      <SliderPrimitive.Range className="ui-slider-range" />
    </SliderPrimitive.Track>
    <SliderPrimitive.Thumb className="ui-slider-thumb" aria-label={label} />
  </SliderPrimitive.Root>
);

export { Slider };
