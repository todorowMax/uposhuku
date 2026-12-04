"use client";

// Оплата розміщення: сума, рівень після оплати, згода з офертою. Кнопку «Оплатити» тримає закріплений низ екрана.

import { CheckboxField } from "@/components/ui/checkbox";
import type { PlacementFlow } from "@/components/placement/use-placement-flow";
import { TIER_NAMES } from "@/lib/placement/tiers";

export namespace PlacementCheckoutTypes {
  export type Props = Pick<PlacementFlow, "amount" | "tierAfter" | "agreed" | "offerChanged"> & {
    total: number;
    offerVersion: string;
    processing: boolean;
    onAgree: (value: boolean) => void;
  };
}

const PRICE = new Intl.NumberFormat("uk-UA");
const DATE = new Intl.DateTimeFormat("uk-UA", { dateStyle: "long", timeZone: "UTC" });

export const PlacementCheckout = ({
  amount, total, tierAfter, agreed, offerVersion, offerChanged, processing, onAgree,
}: PlacementCheckoutTypes.Props) => (
  <>
    <div className="place-checkout">
      <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Оплата через monobank</p>
      <dl className="my-3 space-y-2 text-sm tabular-nums text-ink">
        <div className="flex justify-between gap-3">
          <dt>Зараз сплачено</dt><dd className="text-end">{PRICE.format(total)} ₴</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt>{total > 0 ? "Доплата" : "До сплати"}</dt><dd className="text-end">{PRICE.format(amount)} ₴</dd>
        </div>
        <div className="flex justify-between gap-3 font-semibold">
          <dt>Після оплати</dt><dd className="text-end">{PRICE.format(total + amount)} ₴</dd>
        </div>
      </dl>
      <p className="text-xs text-ink-muted">Рівень після оплати · {tierAfter} · {TIER_NAMES[tierAfter]}</p>
    </div>
    <CheckboxField
      id="place-offer"
      checked={agreed}
      disabled={processing}
      onCheckedChange={(value) => onAgree(value === true)}
      label={
        <>
          Погоджуюсь з{" "}
          <a href="/offer" target="_blank" rel="noreferrer" className="auth-link">
            договором публічної оферти
          </a>{" "}
          (редакція від <time dateTime={offerVersion}>{DATE.format(new Date(offerVersion))}</time>){" "}
          і прошу змінити рівень розміщення одразу після оплати. Розумію, що протягом 14 днів можу попросити повернення коштів.
        </>
      }
    />
    <p className="pe-hint">
      <span role="status" className={offerChanged ? "mb-2 block" : undefined}>
        {offerChanged && "Оферта оновилася. Прочитайте нову редакцію й підтвердьте згоду ще раз."}
      </span>
      Оплата карткою через monobank. Після підтвердження банку сума додасться до сплаченого.
    </p>
  </>
);
