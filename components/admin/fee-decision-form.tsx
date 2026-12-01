"use client";

// Рішення модератора у спорі щодо комісії: «платіж був» чи «платежу не було», обов'язковий коментар, код автентифікатора
// й підтвердження. Гроші банку воно не рухає, але визначає, чи платить замовник комісію.

import { Loader2 } from "@/components/icons";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/input";
import { RadioCard, RadioGroup } from "@/components/ui/radio-group";
import { DECISION_COMMENT_MAX, FEE_DECISION_LABEL } from "@/lib/admin/types";
import type { FeeDecision } from "@/lib/deals/types";
import { useFeeDecision } from "./use-fee-decision";

const HINT: Record<FeeDecision, string> = {
  paid: "Комісія лишається, а ще не записану буде записано.",
  not_paid: "Комісію не записуємо або знімаємо коригуванням. Етап знову чекає оплати, завершена угода відкривається.",
};

export const FeeDecisionForm = ({ disputeId }: { disputeId: string }) => {
  const form = useFeeDecision(disputeId);
  const id = `fee-${disputeId}`;
  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (form.ready) form.setConfirming(true);
      }}
    >
      <RadioGroup value={form.decision} onValueChange={(value) => form.setDecision(value as FeeDecision)} aria-label="Рішення у спорі щодо комісії">
        {(["paid", "not_paid"] as const).map((item) => (
          <RadioCard key={item} id={`${id}-${item}`} value={item} title={FEE_DECISION_LABEL[item]} hint={HINT[item]} />
        ))}
      </RadioGroup>
      <Field label="Коментар для сторін" htmlFor={`${id}-comment`} hint="Його побачать обидві сторони в розмові, а ми збережемо в записі спору." error={form.commentError}>
        <Textarea id={`${id}-comment`} rows={4} value={form.comment} maxLength={DECISION_COMMENT_MAX} onChange={(event) => form.setComment(event.target.value)} aria-invalid={form.commentError ? true : undefined} />
      </Field>
      <Field label="Код автентифікатора" htmlFor={`${id}-totp`} hint="Шість цифр із застосунку, як для інших рішень з грошима.">
        <Input id={`${id}-totp`} inputMode="numeric" autoComplete="one-time-code" value={form.totp} onChange={(event) => form.setTotp(event.target.value.replace(/\D/g, "").slice(0, 6))} className="tabular-nums" />
      </Field>
      {form.error && (
        <p role="alert" className="auth-error">
          {form.error}
        </p>
      )}
      <Button type="submit" disabled={!form.ready || form.busy} className="w-auto px-5">
        Застосувати рішення
      </Button>
      <AlertDialog open={form.confirming} onOpenChange={(open) => !form.busy && form.setConfirming(open)}>
        <AlertDialogContent>
          <AlertDialogTitle>{form.decision ? FEE_DECISION_LABEL[form.decision] : ""}?</AlertDialogTitle>
          <AlertDialogDescription>{form.decision ? HINT[form.decision] : ""} Обидві сторони побачать ваш коментар. Скасувати рішення не можна.</AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={form.busy}>Назад</AlertDialogCancel>
            <Button disabled={form.busy} onClick={() => void form.submit()} className="w-auto px-4">
              {form.busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
              Так, застосувати
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </form>
  );
};
