// Червона точка «тут щось варто зробити» з текстом для скрінрідера. Стилі: .ui-notice-dot в ui-primitives.css.

import type * as React from "react";
import { cn } from "@/lib/utils";

export namespace NoticeDotTypes {
  export type Props = Omit<React.ComponentProps<"span">, "children"> & { label: string };
}

const NoticeDot = ({ label, className, ...props }: NoticeDotTypes.Props) => (
  <span className={cn("ui-notice-dot", className)} {...props}>
    <span className="sr-only">{label}</span>
  </span>
);

export { NoticeDot };
