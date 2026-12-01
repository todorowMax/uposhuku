"use client";

// components/deals/deal-screen/use-review-form.ts
//
// Логіка відгуку про роботу: відгук по угоді (undefined, поки вантажиться), вибір оцінки, надсилання.

import { useEffect, useState } from "react";
import { ApiError } from "@/lib/auth/client";
import { fetchMyReview, sendReview } from "@/lib/reviews/client";
import type { Review } from "@/lib/reviews/types";
import { useAutoGrow } from "@/lib/ui/auto-grow";

export const useDealReview = (dealId: string) => {
  const [review, setReview] = useState<Review | null | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    void fetchMyReview(dealId)
      .then((loaded) => !cancelled && setReview(loaded))
      .catch(() => !cancelled && setReview(null));
    return () => {
      cancelled = true;
    };
  }, [dealId]);

  return [review, setReview] as const;
};

export const useReviewForm = (dealId: string) => {
  const [existing, setExisting] = useDealReview(dealId);
  const [stars, setStars] = useState(0);
  const [hover, setHover] = useState(0);
  const [text, setText] = useState("");
  const textRef = useAutoGrow(text, 8);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!stars) return setError("Оберіть оцінку.");
    setBusy(true);
    setError(null);
    try {
      setExisting(await sendReview(dealId, stars, text));
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : "Не вдалося надіслати відгук.");
    } finally {
      setBusy(false);
    }
  };

  return { existing, stars, setStars, shown: hover || stars, setHover, text, setText, textRef, busy, error, submit, open, setOpen };
};
