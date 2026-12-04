"use client";

// Дії над людиною в «Розміщення»: «Зняти з карти» (причина, код автентифікатора, підтвердження з поясненням, що банківське
// повернення робиться вручну) або, для знятих, «Дозволити повернення на карту».

import { Loader2 } from "@/components/icons";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/input";
import { DECISION_COMMENT_MAX } from "@/lib/admin/types";
import { usePlacementRemoval } from "./use-placement-removal";

export const PlacementActions = ({ userId, removed, total, onChanged }: { userId: string; removed: boolean; total: number; onChanged?: () => void }) => {
  const form = usePlacementRemoval(userId, onChanged);
  const id = `placement-${userId}`;
  if (removed) {
    return (
      <div className="mt-2 grid gap-2">
        {form.error && (
          <p role="alert" className="auth-error">
            {form.error}
          </p>
        )}
        <Button variant="secondary" disabled={form.busy} onClick={() => void form.lift()} className="w-auto px-4">
          {form.busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
          Дозволити повернення на карту
        </Button>
      </div>
    );
  }
  if (!form.open) {
    return (
      <Button variant="secondary" onClick={() => form.setOpen(true)} className="mt-2 w-auto px-4">
        Зняти з карти
      </Button>
    );
  }
  return (
    <form
      className="mt-2 grid gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (form.ready) form.setConfirming(true);
      }}
    >
      <Field label="Причина" htmlFor={`${id}-reason`} hint="Лишається в журналі разом з вашою поштою." error={form.reasonError}>
        <Textarea id={`${id}-reason`} rows={3} value={form.reason} maxLength={DECISION_COMMENT_MAX} onChange={(event) => form.setReason(event.target.value)} aria-invalid={form.reasonError ? true : undefined} />
      </Field>
      <Field label="Код автентифікатора" htmlFor={`${id}-totp`} hint="Шість цифр із застосунку, як для інших рішень з грошима.">
        <Input id={`${id}-totp`} inputMode="numeric" autoComplete="one-time-code" value={form.totp} onChange={(event) => form.setTotp(event.target.value.replace(/\D/g, "").slice(0, 6))} className="tabular-nums" />
      </Field>
      {form.error && (
        <p role="alert" className="auth-error">
          {form.error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={!form.ready || form.busy} className="w-auto px-4">
          Зняти з карти
        </Button>
        <Button type="button" variant="secondary" disabled={form.busy} onClick={() => form.setOpen(false)} className="w-auto px-4">
          Скасувати
        </Button>
      </div>
      <AlertDialog open={form.confirming} onOpenChange={(open) => !form.busy && form.setConfirming(open)}>
        <AlertDialogContent>
          <AlertDialogTitle>Зняти з карти?</AlertDialogTitle>
          <AlertDialogDescription>
            Профіль буде знято з карти, оплачений рівень обнулено записом «повернення» на {total} ₴, а публікація заборонена, поки ви не дозволите. Гроші в банку цей крок не повертає: повертайте їх вручну.
          </AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={form.busy}>Назад</AlertDialogCancel>
            <Button disabled={form.busy} onClick={() => void form.remove()} className="w-auto px-4">
              {form.busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
              Так, зняти
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </form>
  );
};
