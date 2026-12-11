"use client";

// Вибір рівня розміщення: три маркери у справжній пропорції, опис вибраного, попередження про те, що розмір можуть перебити.

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioTile } from "@/components/ui/radio-group";
import { Slider } from "@/components/ui/slider";
import { MAX_PAYMENT, MIN_PAYMENT, TIER_NAMES, TIER_PX } from "@/lib/placement/tiers";
import type { PlacementTier } from "@/lib/map/types";
import type { PlacementFlow } from "@/components/placement/use-placement-flow";

export namespace PlacementTiersTypes {
  export type Props = Pick<PlacementFlow, "current" | "selected" | "needed" | "range" | "amount" | "tierAfter"> & {
    /** Скільки вже сплачено: сума в полі додається до неї. */
    total: number;
    photo: string;
    name: string;
    onSelect: (tier: PlacementTier) => void;
    onAmount: (value: number) => void;
    onCommit: (value?: number) => void;
  };
}

const PRICE = new Intl.NumberFormat("uk-UA");
const CHOICES = [
  { tier: 2, name: "Старт", description: "Невеликий маркер, і вас уже видно на карті." },
  { tier: 4, name: "Професійний", description: "Помітніший маркер і більше шансів отримати замовлення." },
  { tier: 6, name: "Топ", description: "Найбільший маркер: вас помітять першими." },
] as const;

/** Сума доплати: повзунок усередині діапазону вибраної плитки й точне введення. Дотягнули до краю, вибір переходить на наступну. */
const PlacementAmount = ({ current, total, selected, range, amount, tierAfter, onAmount, onCommit }: Pick<PlacementTiersTypes.Props, "current" | "total" | "selected" | "range" | "amount" | "tierAfter" | "onAmount" | "onCommit">) => {
  // Поки людина друкує, показуємо її рядок; після виходу з поля поле знову показує суму.
  const [draft, setDraft] = useState<string | null>(null);
  const finish = () => {
    const value = Number(draft);
    const valid = draft !== null && draft !== "" && Number.isFinite(value);
    if (valid) onAmount(value);
    setDraft(null);
    onCommit(valid ? value : undefined);
  };
  const slidable = range.max > range.min;
  return (
    <div className="place-amount">
      <div className="place-amount-row">
        <label htmlFor="place-amount-input" className="place-amount-label">{total > 0 ? "Доплата, ₴" : "Сума, ₴"}</label>
        <Input
          id="place-amount-input" className="place-amount-input" type="number" inputMode="numeric" min={MIN_PAYMENT} max={MAX_PAYMENT} step={1}
          value={draft ?? String(amount)} onFocus={() => setDraft(String(amount))} onChange={(event) => setDraft(event.target.value)} onBlur={finish}
          onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
        />
      </div>
      {slidable && (
        <>
          <Slider
            key={selected} label="Сума розміщення" min={range.min} max={range.max} step={1}
            value={Math.min(range.max, Math.max(range.min, amount))} onValueChange={onAmount} onValueCommit={onCommit}
          />
          <div className="place-amount-scale" aria-hidden="true">
            <span>{PRICE.format(range.min)} ₴</span>
            <span>{PRICE.format(range.max)} ₴</span>
          </div>
        </>
      )}
      <p className="place-amount-tier" aria-live="polite">
        {tierAfter > current ? `Рівень після оплати: ${TIER_NAMES[tierAfter]}` : `Рівень лишається: ${TIER_NAMES[tierAfter]}`}
        {total > 0 && ` · разом сплачено буде ${PRICE.format(total + amount)} ₴`}
      </p>
    </div>
  );
};

export const PlacementTiers = ({ current, total, selected, needed, range, amount, tierAfter, photo, name, onSelect, onAmount, onCommit }: PlacementTiersTypes.Props) => (
  <>
    <RadioGroup className="place-tiers" aria-label="Рівень розміщення" value={String(selected)} onValueChange={(value) => onSelect(Number(value) as PlacementTier)}>
      {CHOICES.map(({ tier, name: tierName }) => {
        // Плитка вичерпана, коли її діапазон повністю нижче за ваш рівень; плитка вашого діапазону лишається для доплати.
        const owned = (tier === 2 && current >= 4) || (tier === 4 && current === 6);
        const chosen = tier === selected;
        const size = Math.round(TIER_PX[(chosen ? tierAfter : tier) - 1] * 1.6);
        return (
          <RadioTile key={tier} id={`place-tier-${tier}`} value={String(tier)} disabled={owned} className="place-tier" data-selected={chosen || undefined} data-owned={owned || undefined} data-current={tier === current || undefined}>
            <span className="place-tier-preview" aria-hidden="true">
              <span className="place-dot" style={{ width: size, height: size, ...(chosen && photo ? { backgroundImage: `url(${photo})` } : null) }}>
                {chosen && !photo && <span className="text-sm font-semibold">{name.trim().charAt(0) || "?"}</span>}
              </span>
            </span>
            <span className="place-tier-name">{tierName}</span>
            <span className="place-tier-price">{owned ? "є" : chosen ? `${total > 0 ? "+" : ""}${PRICE.format(amount)} ₴` : `від ${PRICE.format(needed(tier))} ₴`}</span>
          </RadioTile>
        );
      })}
    </RadioGroup>
    <PlacementAmount current={current} total={total} selected={selected} range={range} amount={amount} tierAfter={tierAfter} onAmount={onAmount} onCommit={onCommit} />
    <p key={selected} className="place-choice-description" aria-live="polite">
      {CHOICES.find((choice) => choice.tier === selected)?.description}
    </p>
    <p className="place-warn" role="note">
      Інші виконавці можуть змінити ваш розмір на карті. Повернути його можна доплатою.
    </p>
  </>
);
