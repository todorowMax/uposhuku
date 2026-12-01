// components/deals/deal-screen/parts/review-card.tsx
//
// Карточка залишеного відгуку: заголовок, зірки, текст. Одна для замовника («Дякуємо») й виконавця.

import type * as React from "react";
import { Stars } from "@/components/deals/stars";
import type { Review } from "@/lib/reviews/types";

export namespace ReviewCardTypes {
  export type Props = { title: string; icon: React.ReactNode; review: Pick<Review, "stars" | "text">; children?: React.ReactNode };
}

export const ReviewCard = ({ title, icon, review, children }: ReviewCardTypes.Props) => (
  <div className="deal-box">
    <div className="flex items-center gap-1.5 text-sm font-semibold text-ink">
      {icon}
      {title}
    </div>
    <Stars value={review.stars} />
    {review.text && <p className="mt-1.5 text-xs leading-snug text-ink">{review.text}</p>}
    {children}
  </div>
);
