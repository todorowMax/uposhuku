"use client";

import { useState } from "react";
import { savePlacementGrant } from "@/lib/admin/placement-client";
import { DECISION_COMMENT_MIN } from "@/lib/admin/types";
import type { AdminPlacementPerson } from "@/lib/server/admin-placement-repo";

export const usePlacementGrant = (person: AdminPlacementPerson, onSaved: () => void) => {
  const [open, setOpen] = useState(false);
  const [tier, setTier] = useState(person.grantTier ?? 2);
  const [reason, setReason] = useState("");
  const [totp, setTotp] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const ready = reason.trim().length >= DECISION_COMMENT_MIN && /^\d{6}$/.test(totp) && !busy;
  const hint = !totp && reason.trim().length < DECISION_COMMENT_MIN ? `Щоб зберегти: причина від ${DECISION_COMMENT_MIN} символів і код автентифікатора з 6 цифр.` : reason.trim().length < DECISION_COMMENT_MIN ? `Причина має містити від ${DECISION_COMMENT_MIN} символів.` : !/^\d{6}$/.test(totp) ? "Код автентифікатора: 6 цифр." : "";
  const save = async (value: number | null) => {
    if (!ready) return;
    setError("");
    setBusy(true);
    try {
      await savePlacementGrant(person.id, { tier: value, reason, totp, expectedId: person.grantId ?? 0 });
      setOpen(false);
      setReason("");
      setTotp("");
      onSaved();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Не вдалося зберегти розміщення.");
    } finally {
      setBusy(false);
    }
  };

  return { open, setOpen, tier, setTier, reason, setReason, totp, setTotp, busy, error, setError, ready, hint, save };
};
