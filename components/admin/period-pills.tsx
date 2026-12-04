"use client";

import { Button } from "@/components/ui/button";

export namespace PeriodPillsTypes {
  export type Option<T extends string> = { value: T; label: string };
  export type Props<T extends string> = { label: string; options: Option<T>[]; value: T; onChange: (value: T) => void };
}

/** Пилюлі періоду (7д, 30д, усе) для розділів статистики: одна група кнопок із aria-pressed. */
export const PeriodPills = <T extends string>({ label, options, value, onChange }: PeriodPillsTypes.Props<T>) => (
  <div role="group" aria-label={label} className="flex flex-wrap gap-2">
    {options.map((option) => (
      <Button key={option.value} variant={value === option.value ? "primary" : "secondary"} aria-pressed={value === option.value} onClick={() => onChange(option.value)}>
        {option.label}
      </Button>
    ))}
  </div>
);
