"use client";

// Ручне коригування комісії боржника: збільшити чи зменшити, сума, обов'язкова причина, код автентифікатора й
// підтвердження. Це грошове рішення: запис у журналі лишається назавжди, виправити його можна лише ще одним.

import { Loader2 } from "@/components/icons";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/input";
import { RadioCard, RadioGroup } from "@/components/ui/radio-group";
import { DECISION_COMMENT_MAX } from "@/lib/admin/types";
import { signedKop } from "@/lib/fees/view";
import { useFeeAdjust, type FeeAdjustTypes } from "./use-fee-adjust";

const DIRECTIONS: { value: FeeAdjustTypes.Direction; title: string; hint: string }[] = [
  { value: "reduce", title: "Зменшити борг", hint: "Гасить найстаріші нарахування, як оплата." },
  { value: "add", title: "Збільшити борг", hint: "Нове нарахування зі строком за нинішнім кварталом." },
];

export const FeeAdjustForm = ({ userId }: { userId: string }) => {
  const form = useFeeAdjust(userId);
  const id = `adjust-${userId}`;
  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (form.ready) form.setConfirming(true);
      }}
    >
      <RadioGroup value={form.direction} onValueChange={(value) => form.setDirection(value as FeeAdjustTypes.Direction)} aria-label="Напрям коригування">
        {DIRECTIONS.map((item) => (
          <RadioCard key={item.value} id={`${id}-${item.value}`} value={item.value} title={item.title} hint={item.hint} />
        ))}
      </RadioGroup>
      <Field label="Сума, ₴" htmlFor={`${id}-amount`} error={form.amountError}>
        <Input id={`${id}-amount`} inputMode="decimal" value={form.amount} onChange={(event) => form.setAmount(event.target.value)} aria-invalid={form.amountError ? true : undefined} className="tabular-nums" />
      </Field>
      <Field label="Причина" htmlFor={`${id}-reason`} hint="Людина побачить її в журналі на екрані «Комісія платформи»." error={form.reasonError}>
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
      <Button type="submit" disabled={!form.ready || form.busy} className="w-auto px-5">
        Записати коригування
      </Button>
      <AlertDialog open={form.confirming} onOpenChange={(open) => !form.busy && form.setConfirming(open)}>
        <AlertDialogContent>
          <AlertDialogTitle>Коригування {signedKop(form.signedKop)}?</AlertDialogTitle>
          <AlertDialogDescription>Запис потрапить у журнал із вашою поштою. Прибрати його не можна, лише додати ще один.</AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={form.busy}>Назад</AlertDialogCancel>
            <Button disabled={form.busy} onClick={() => void form.submit()} className="w-auto px-4">
              {form.busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
              Так, записати
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </form>
  );
};
