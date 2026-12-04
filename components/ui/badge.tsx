// Плашка стану: слово завжди є в тексті, колір лише допомагає (DS-8).

import type * as React from "react";
import { cn } from "@/lib/utils";

const TONES = {
  neutral: "bg-ink/10 text-ink",
  accent: "bg-accent-soft text-accent-ink",
  danger: "bg-danger/10 text-danger",
  ok: "bg-online/30 text-ink",
} as const;

export namespace BadgeTypes {
  export type Tone = keyof typeof TONES;
  export type Props = React.ComponentProps<"span"> & { tone?: Tone };
}

const Badge = ({ className, tone = "neutral", ...props }: BadgeTypes.Props) => (
  <span data-slot="badge" className={cn("inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap", TONES[tone], className)} {...props} />
);

export { Badge };
