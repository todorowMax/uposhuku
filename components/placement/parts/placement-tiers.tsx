"use client";

// Вибір рівня розміщення: три маркери у справжній пропорції, опис вибраного, попередження про те, що розмір можуть перебити.

import { useState } from "react";
import { NumberField } from "@/components/ui/number-field";
import { RadioGroup, RadioTile } from "@/components/ui/radio-group";
import { Slider } from "@/components/ui/slider";
import { MAX_PAYMENT, TIER_NAMES, TIER_PX } from "@/lib/placement/tiers";
import type { PlacementTier } from "@/lib/map/types";
import type { PlacementFlow } from "@/components/placement/use-placement-flow";

export namespace PlacementTiersTypes {
  export type Props = Pick<PlacementFlow, "current" | "selected" | "needed" | "range" | "amount" | "minAmount" | "tierAfter"> & {
    /** Скільки вже сплачено: доплата додається до неї. */
    total: number;
    photo: string;
    name: string;
    onSelect: (tier: PlacementTier) => void;
    onAmount: (value: number | null) => void;
    onCommit: (value: number | null) => void;
  };
}

const PRICE = new Intl.NumberFormat("uk-UA");
const CHOICES = [
  { tier: 2, name: "Старт", description: "Невеликий маркер, і вас уже видно на карті." },
  { tier: 4, name: "Професійний", description: "Помітніший маркер і більше шансів отримати замовлення." },
  { tier: 6, name: "Топ", description: "Найбільший маркер: вас помітять першими." },
] as const;

type AmountProps = Pick<PlacementTiersTypes.Props, "current" | "total" | "selected" | "range" | "amount" | "minAmount" | "tierAfter" | "onAmount" | "onCommit">;

/**
 * Сума доплати. Повзунок і шкала показують, скільки буде сплачено разом; поле, «−/+» і плитка — доплату
 * (разом мінус сплачене). Набране в полі одразу стає сумою до оплати, а після виходу з поля її підрізає
 * до мінімуму й переводить вибір на плитку свого діапазону.
 */
const PlacementAmount = ({ current, total, selected, range, amount, minAmount, tierAfter, onAmount, onCommit }: AmountProps) => {
  // Поки людина друкує, показуємо її рядок; після виходу з поля поле знову показує суму.
  const [draft, setDraft] = useState<string | null>(null);
  const type = (value: string) => {
    setDraft(value);
    onAmount(value === "" ? null : Number(value));
  };
  const finish = () => {
    if (draft === null) return;
    setDraft(null);
    onCommit(draft === "" ? null : Number(draft));
  };
  const step = (delta: -1 | 1) => {
    setDraft(null);
    onCommit(delta > 0 ? Math.max(amount + 1, minAmount) : amount - 1);
  };
  const slidable = range.max > range.min;
  const after = total + amount;
  const label = total > 0 ? "Доплата, ₴" : "Сума, ₴";
  return (
    <div className="place-amount">
      <div className="place-amount-row">
        <label htmlFor="place-amount-input" className="place-amount-label">{label}</label>
        <NumberField
          id="place-amount-input" className="place-amount-input" placeholder={String(minAmount)} aria-describedby="place-amount-min"
          value={draft ?? (amount > 0 ? String(amount) : "")} onValueChange={type} onBlur={finish}
          onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
          onStep={step} canDecrement={amount > minAmount} canIncrement={amount < MAX_PAYMENT}
          decrementLabel="Зменшити доплату на 1 ₴" incrementLabel="Збільшити доплату на 1 ₴"
        />
      </div>
      <p id="place-amount-min" className="place-amount-min">{total > 0 ? "Мінімальна доплата" : "Мінімальна сума"} {PRICE.format(minAmount)} ₴</p>
      {slidable && (
        <>
          <Slider
            key={selected} label="Разом сплачено після оплати" min={range.min} max={range.max} step={1}
            value={Math.min(range.max, Math.max(range.min, after))}
            onValueChange={(value) => onAmount(value - total)} onValueCommit={(value) => onCommit(value - total)}
          />
          <div className="place-amount-scale" aria-hidden="true">
            <span>{PRICE.format(range.min)} ₴</span>
            <span>{PRICE.format(range.max)} ₴</span>
          </div>
        </>
      )}
      <p className="place-amount-tier" aria-live="polite">
        {amount <= 0
          ? `Зараз сплачено ${PRICE.format(total)} ₴. Оберіть доплату полем або повзунком.`
          : <>
            {tierAfter > current ? `Рівень після оплати: ${TIER_NAMES[tierAfter]}` : `Рівень лишається: ${TIER_NAMES[tierAfter]}`}
            {total > 0 && ` · разом сплачено буде ${PRICE.format(after)} ₴`}
            {amount >= minAmount && ". У межах одного рівня ви будете вище за тих, у кого менша сума розміщення."}
          </>}
      </p>
    </div>
  );
};

/** Підпис ціни на плитці: на вибраній — доплата (або вже сплачене, поки доплати немає), на інших — ціна рівня разом. */
const tilePrice = ({ owned, chosen, total, amount, price }: { owned: boolean; chosen: boolean; total: number; amount: number; price: number }) => {
  if (owned) return "є";
  if (!chosen) return `від ${PRICE.format(price)} ₴`;
  if (amount <= 0) return `сплачено ${PRICE.format(total)} ₴`;
  return `${total > 0 ? "+" : ""}${PRICE.format(amount)} ₴`;
};

export const PlacementTiers = ({ current, total, selected, needed, range, amount, minAmount, tierAfter, photo, name, onSelect, onAmount, onCommit }: PlacementTiersTypes.Props) => (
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
            <span className="place-tier-price">{tilePrice({ owned, chosen, total, amount, price: total + needed(tier) })}</span>
          </RadioTile>
        );
      })}
    </RadioGroup>
    <PlacementAmount current={current} total={total} selected={selected} range={range} amount={amount} minAmount={minAmount} tierAfter={tierAfter} onAmount={onAmount} onCommit={onCommit} />
    <p key={selected} className="place-choice-description" aria-live="polite">
      {CHOICES.find((choice) => choice.tier === selected)?.description}
    </p>
    <p className="place-warn" role="note">
      Інші виконавці можуть змінити ваш розмір на карті. Повернути його можна доплатою.
    </p>
  </>
);
