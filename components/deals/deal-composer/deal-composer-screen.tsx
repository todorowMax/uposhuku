"use client";

// components/deals/deal-composer/deal-composer-screen.tsx
//
// «Зафіксувати умови» за відгуком на екрані: поля одним стовпцем, унизу кнопка й помилка сервера.

import { Loader2 } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Screen } from "@/components/ui/screen";
import type { Deal } from "@/lib/deals/types";
import type { OfferResponse } from "@/lib/requests/types";
import { DealComposer } from "./deal-composer";
import { useDealComposer } from "./use-deal-composer";

export const DealComposerScreen = ({ open, response, onOpenChange, onDone }: { open: boolean; response: OfferResponse; onOpenChange: (open: boolean) => void; onDone: (deal: Deal) => void }) => {
  const form = useDealComposer(response, onDone);
  return (
    <Screen
      open={open}
      onOpenChange={onOpenChange}
      title="Зафіксувати умови"
      desktop="panel"
      footer={
        <div className="grid gap-2">
          {form.error && (
            <p role="alert" className="auth-error">
              {form.error}
            </p>
          )}
          <Button variant="offer" disabled={form.busy || !form.agree || form.feeCheck !== null || Boolean(form.problem && !form.error && form.stages.length === 0)} onClick={() => void form.submit()} className="w-full">
            {form.busy && <Loader2 className="size-4 animate-spin" />}
            Зафіксувати умови
          </Button>
        </div>
      }
    >
      <DealComposer form={form} offer={response} />
    </Screen>
  );
};
