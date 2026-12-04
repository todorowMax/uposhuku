import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { formatMoney, formatStamp } from "@/lib/admin/format";
import type { listPlacementInvoiceReserves } from "@/lib/server/placement-invoice-recovery-repo";

export namespace PlacementRecoveryListTypes {
  export type Props = { reserves: Awaited<ReturnType<typeof listPlacementInvoiceReserves>>; missingReference: boolean };
}

export const PlacementRecoveryList = ({ reserves, missingReference }: PlacementRecoveryListTypes.Props) => (
  <section className="adm-card">
    <h2 className="adm-h2">Непідтверджені рахунки</h2>
    <form action="/admin/placements" className="mb-3 grid gap-2">
      <Field label="Код операції" htmlFor="placement-recovery-search" error={missingReference ? "Рахунок не знайдено." : undefined}>
        <Input id="placement-recovery-search" name="reserve" type="search" pattern="pin_[0-9a-fA-F]{8}" maxLength={12} autoComplete="off" aria-invalid={missingReference || undefined} required />
      </Field>
      <Button type="submit" className="w-fit">Знайти рахунок</Button>
    </form>
    {reserves.length > 0 ? (
      <ul className="adm-list">
        {reserves.map((reserve) => (
          <li key={reserve.id}>
            <Link href={"/admin/placements/invoices/" + encodeURIComponent(reserve.id)} prefetch={false} className="adm-item">
              <span className="adm-item-title">{reserve.id} · {formatMoney(reserve.amount)}</span>
              <time className="adm-item-meta" dateTime={new Date(reserve.createdAt).toISOString()}>
                {formatStamp(new Date(reserve.createdAt).toISOString())}
              </time>
            </Link>
          </li>
        ))}
      </ul>
    ) : <p className="adm-muted">Непідтверджених рахунків немає.</p>}
  </section>
);
