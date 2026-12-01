"use client";

// components/fees/fee-due-sheet.tsx
//
// Шторка «Сплатіть … щоб продовжити»: відкривається після відмови `fee_overdue` (lib/fees/gate.ts) і веде на
// «Комісія платформи». Це швидка дія з однією кнопкою, тож за DESIGN.md («Шари») шторка; екран «Комісія платформи» відкриваємо лише
// після того, як вона закрилась.

import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { formatKop } from "@/lib/deals/price";
import { feesOpenStore, feesStore, refreshFees } from "@/lib/fees/client";
import { closeFeeSheet, feeSheetStore } from "@/lib/fees/gate";
import { debtKop } from "@/lib/fees/view";
import { useStore } from "@/lib/store";
import { openAfterLayers } from "@/lib/ui/use-layer-history";

export const FeeDueSheet = () => {
  const open = useStore(feeSheetStore)?.open ?? false;
  const overview = useStore(feesStore);
  const overdue = overview?.restriction?.overdueKop ?? 0;
  const debt = debtKop(overview?.balanceKop ?? 0);

  // Суму беремо свіжу: людина могла вже заплатити в іншій вкладці.
  useEffect(() => {
    if (open) void refreshFees();
  }, [open]);

  const openAccount = () => {
    closeFeeSheet();
    openAfterLayers(() => feesOpenStore.set(true));
  };

  return (
    <Sheet open={open} onOpenChange={(next) => !next && closeFeeSheet()}>
      <SheetContent>
        <SheetTitle className="ui-sheet-title">{overdue > 0 ? `Сплатіть ${formatKop(overdue)}, щоб продовжити` : "Сплатіть комісію, щоб продовжити"}</SheetTitle>
        <SheetBody className="grid gap-3 text-sm">
          <SheetDescription className="text-ink-muted">
            Строк оплати комісії платформи минув. Поки її не сплачено, не можна публікувати запити, створювати й приймати угоди та починати нові розмови. Прийняті угоди й наявні розмови працюють.
          </SheetDescription>
          {overdue > 0 && debt > overdue && <p className="text-ink">Увесь борг: {formatKop(debt)}.</p>}
          <Button onClick={openAccount}>Відкрити «Комісія платформи»</Button>
        </SheetBody>
      </SheetContent>
    </Sheet>
  );
};
