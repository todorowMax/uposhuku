"use client";

import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DECISION_COMMENT_MAX } from "@/lib/admin/types";
import type { AdminPlacementPerson } from "@/lib/server/admin-placement-repo";
import { PAID_TIERS, TIER_NAMES, TIER_PX } from "@/lib/placement/tiers";
import { usePlacementGrant } from "./use-placement-grant";

type Props = {
  person: AdminPlacementPerson;
  onSaved: () => void;
};

export const PlacementGrantFields = ({ person, onSaved }: Props) => {
  const { open, setOpen, tier, setTier, reason, setReason, totp, setTotp, busy, error, setError, ready, hint, save } = usePlacementGrant(person, onSaved);
  const id = `grant-${person.id}`;
  if (!person.eligible) return null;
  if (!open) {
    return (
      <Button variant="secondary" className="mt-2 w-auto px-4" onClick={() => setOpen(true)}>
        {person.grantTier ? "Змінити ручне розміщення" : "Видати розміщення"}
      </Button>
    );
  }

  return (
    <form className="mt-2 grid gap-3" onSubmit={(event) => {
      event.preventDefault();
      if (person.missing.length === 0 && tier !== person.grantTier) void save(tier);
    }}>
      {person.missing.length > 0 && <p className="adm-muted">Для публікації бракує: {person.missing.join(", ")}.</p>}
      {!person.published && person.missing.length === 0 && <p className="adm-muted">Після видачі профіль буде опубліковано.</p>}
      <Field label="Мінімальний рівень" htmlFor={`${id}-tier`}>
        <Select value={String(tier)} onValueChange={(value) => setTier(Number(value))} disabled={busy}>
          <SelectTrigger id={`${id}-tier`} className="w-full"><SelectValue /></SelectTrigger>
          <SelectContent>
            {PAID_TIERS.map((level) => <SelectItem key={level} value={String(level)}>{level} · {TIER_NAMES[level]} · {TIER_PX[level - 1]} px</SelectItem>)}
          </SelectContent>
        </Select>
      </Field>
      <Field label="Причина" htmlFor={`${id}-reason`}>
        <Textarea id={`${id}-reason`} value={reason} onChange={(event) => setReason(event.target.value)} maxLength={DECISION_COMMENT_MAX} rows={2} disabled={busy} />
      </Field>
      <Field label="Код автентифікатора" htmlFor={`${id}-totp`}>
        <Input id={`${id}-totp`} inputMode="numeric" autoComplete="one-time-code" value={totp} onChange={(event) => setTotp(event.target.value.replace(/\D/g, "").slice(0, 6))} disabled={busy} />
      </Field>
      {hint && !busy && <p id={`${id}-hint`} className="adm-muted">{hint}</p>}
      {tier === person.grantTier && <p className="adm-muted">Цей рівень уже видано: оберіть інший, щоб змінити.</p>}
      {error && <p role="alert" className="auth-error">{error}</p>}
      {busy && <p role="status" className="adm-muted">Зберігаємо розміщення…</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" className="w-auto px-4" aria-describedby={hint ? `${id}-hint` : undefined} disabled={!ready || person.missing.length > 0 || tier === person.grantTier}>Зберегти</Button>
        {person.grantTier && <Button type="button" variant="secondary" className="w-auto px-4" disabled={!ready} onClick={() => void save(null)}>Відкликати рівень</Button>}
        <Button type="button" variant="quiet" className="w-auto px-4" disabled={busy} onClick={() => { setOpen(false); setTotp(""); setError(""); }}>Скасувати</Button>
      </div>
    </form>
  );
};
