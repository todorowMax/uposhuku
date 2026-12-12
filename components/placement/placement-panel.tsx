"use client";

// components/placement/placement-panel.tsx
//
// «Стати на карту»: разова оплата розміщення. Без оплати людини на карті немає (вона лише відгукується на запити).
// Від 100 ₴ вона зʼявляється, а далі розмір маркера й місце серед пропозицій залежать від суми. Ціни рівнів
// динамічні: рівень діє, поки інші не заплатили більше. Показуємо те, що людина отримує: маркер у справжньому
// розмірі, позначку «Просування» (закон «Про рекламу») і попередження, що розмір можуть перебити.
// Це екран (DESIGN.md, «Шари»), вибір рівня всередині; логіка в `use-placement-flow.ts`, кроки в `parts/`.

import { useLayoutEffect, useRef } from "react";
import { gsap } from "gsap";
import { Loader2 } from "@/components/icons";
import { CurrentPlacement } from "@/components/placement/parts/current-placement";
import { PendingPlacement } from "@/components/placement/parts/pending-placement";
import { PlacementCheckout } from "@/components/placement/parts/placement-checkout";
import { PlacementFaces } from "@/components/placement/parts/placement-faces";
import { PlacementHistory } from "@/components/placement/parts/placement-history";
import { PlacementShell, closePlacement } from "@/components/placement/parts/placement-shell";
import { PlacementTiers } from "@/components/placement/parts/placement-tiers";
import { usePlacementFlow } from "@/components/placement/use-placement-flow";
import type { PlacementReturn, PlacementReturnInvoice } from "@/components/placement/use-placement-return";
import { Button } from "@/components/ui/button";
import { getPerformers } from "@/lib/map/performers";
import type { PlacementTier } from "@/lib/map/types";
import { placementStore } from "@/lib/placement/client";
import type { Placement } from "@/lib/placement/types";
import { TIER_PX } from "@/lib/placement/tiers";
import { profileEditorStore, profileStore } from "@/lib/profile/client";
import { focusPerformerStore } from "@/lib/requests/offers";
import { useStore } from "@/lib/store";
import { openAfterLayers } from "@/lib/ui/use-layer-history";

export namespace PlacementScreenTypes {
  export type Props = {
    returnState: PlacementReturn | null;
    invoice: PlacementReturnInvoice | null;
    check: (invoice: PlacementReturnInvoice) => void;
    dismiss: () => void;
  };
  export type ChooserProps = { photo: string; name: string; check: Props["check"] };
  export type ResultProps = {
    state: PlacementReturn;
    name: string;
    photo: string;
    placement: Placement | null;
    published?: boolean;
    invoice: Props["invoice"];
    check: Props["check"];
    dismiss: Props["dismiss"];
  };
}

const PRICE = new Intl.NumberFormat("uk-UA");
const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export const PlacementScreen = ({ returnState, invoice, check, dismiss }: PlacementScreenTypes.Props) => {
  const profileState = useStore(profileStore);
  const placement = useStore(placementStore);
  const profile = profileState.status === "ready" ? profileState.profile : null;
  if (returnState) {
    return (
      <ReturnResult
        state={returnState} name={profile?.name ?? ""} photo={profile?.photo ?? ""} placement={placement} published={profileState.status === "ready" ? Boolean(profile?.published) : undefined}
        invoice={invoice} check={check} dismiss={dismiss}
      />
    );
  }
  if (!profile?.published) return <NeedProfile />;
  return <Chooser photo={profile.photo} name={profile.name} check={check} />;
};

const NeedProfile = () => (
  <PlacementShell
    title="Стати на карту"
    footer={
      <Button
        className="w-full"
        onClick={() => {
          closePlacement();
          openAfterLayers(() => profileEditorStore.set(true));
        }}
      >
        Заповнити профіль
      </Button>
    }
  >
    <p className="auth-lead">Спершу заповніть і опублікуйте профіль: маркер, який росте з оплатою, це ваше фото на карті.</p>
  </PlacementShell>
);

const PlacementOverviewStatus = ({ failed, retry }: { failed: boolean; retry: () => void }) => (
  <PlacementShell title="Стати на карту" footer={failed && <Button className="w-full" onClick={retry}>Спробувати ще раз</Button>}>
    <p role={failed ? "alert" : "status"} className="auth-lead">
      {failed ? "Не вдалося перевірити рахунки. Спробуйте ще раз." : "Завантажуємо дані про розміщення…"}
    </p>
  </PlacementShell>
);

const GrantedPlacementNote = ({ placement, current, selected, tierAfter }: Pick<ReturnType<typeof usePlacementFlow>, "placement" | "current" | "selected" | "tierAfter">) => {
  if (!placement?.grantedTier) return null;
  return (
    <>
      <p className="auth-lead">Ручне розміщення діє від рівня {placement.grantedTier}. Доплата підвищить його, якщо сплаченої суми вистачить на вищий рівень.</p>
      {current < 6 && selected > current && tierAfter === current && (
        <p className="auth-lead">Однієї доплати зараз недостатньо для вищого рівня.</p>
      )}
    </>
  );
};

const CheckoutStep = ({ flow, toTiers }: { flow: ReturnType<typeof usePlacementFlow>; toTiers: () => void }) => {
  const { amount, step } = flow;
  const back = <Button variant="quiet" onClick={toTiers}>До рівнів</Button>;
  if (!flow.offerVersion) {
    return (
      <PlacementShell
        title="Оплата"
        action={back}
        footer={<Button className="w-full" onClick={flow.retryOverview}>Спробувати ще раз</Button>}
      >
        <p role="alert" className="auth-lead">Не вдалося завантажити чинну редакцію оферти. Спробуйте ще раз.</p>
      </PlacementShell>
    );
  }
  const processing = step === "processing";
  return (
    <PlacementShell
      title="Оплата"
      action={processing ? undefined : back}
      footer={
        <Button className="w-full" disabled={processing || !flow.agreed || !flow.canPay} onClick={() => void flow.pay()}>
          {processing && <Loader2 className="size-4 animate-spin" />}
          {processing ? "Переходимо до оплати…" : `Оплатити ${PRICE.format(amount)} ₴`}
        </Button>
      }
    >
      <PlacementCheckout
        amount={amount} total={flow.placement?.total ?? 0} tierAfter={flow.tierAfter} agreed={flow.agreed} processing={processing}
        offerVersion={flow.offerVersion} offerChanged={flow.offerChanged} onAgree={flow.setAgreed}
      />
    </PlacementShell>
  );
};

const payLabel = (current: PlacementTier, after: PlacementTier) => {
  if (current < 2) return "Опублікуватися на карті";
  return after > current ? "Підвищити рівень" : "Доплатити";
};

const Chooser = ({ photo, name, check }: PlacementScreenTypes.ChooserProps) => {
  const flow = usePlacementFlow();
  const { placement, overview, step, current } = flow;
  const toTiers = () => flow.setStep("choose");
  const back = (label: string, onClick: () => void) => (
    <Button variant="quiet" onClick={onClick}>
      {label}
    </Button>
  );

  if (!overview) {
    return <PlacementOverviewStatus failed={overview === null} retry={flow.retryOverview} />;
  }

  if (flow.history && placement) {
    return (
      <PlacementShell title="Мої платежі" action={back("Назад", () => flow.setHistory(false))}>
        <PlacementHistory payments={placement.payments} />
      </PlacementShell>
    );
  }

  if (overview.pendingInvoice) {
    const invoice = overview.pendingInvoice;
    return (
      <PendingPlacement
        placement={overview.placement} published
        amount={invoice.amount}
        recheck={() => check(invoice)}
        openInvoice={invoice.status === "created" ? {
          id: invoice.id,
          onClosed: (result) => result.status === "success" ? check(invoice) : flow.retryOverview(),
        } : undefined}
        action={placement?.payments.length ? back("Мої платежі", () => flow.setHistory(true)) : undefined}
      />
    );
  }

  if (step === "checkout" || step === "processing") return <CheckoutStep flow={flow} toTiers={toTiers} />;

  if (step === "failed") {
    return (
      <PlacementShell
        title="Оплата не пройшла"
        action={back("До рівнів", toTiers)}
        footer={
          <Button className="w-full" onClick={() => flow.setStep("checkout")}>
            Спробувати ще раз
          </Button>
        }
      >
        <p role="alert" className="auth-error text-sm leading-relaxed">
          {flow.error}
        </p>
      </PlacementShell>
    );
  }

  return (
    <PlacementShell
      title={current >= 2 ? "Ваше розміщення" : "Зʼявитися на карті"}
      footer={
        <Button className="w-full place-publish" disabled={!flow.canPay} onClick={() => flow.setStep("checkout")}>
          {payLabel(current, flow.tierAfter)}
        </Button>
      }
    >
      {current >= 2 ? <CurrentPlacement tier={current} total={placement?.total} /> : <header className="place-hero">
        <PlacementFaces people={flow.others} photo={photo} name={name} />
        <p className="place-hero-lead">Хочете, щоб вас бачили на карті й помічали серед перших? Опублікуйте свій профіль прямо тут.</p>
      </header>}
      <PlacementTiers
        current={current} total={flow.total} selected={flow.selected} needed={flow.needed} range={flow.range} amount={flow.amount} minAmount={flow.minAmount} tierAfter={flow.tierAfter}
        photo={photo} name={name} onSelect={flow.select} onAmount={flow.setAmount} onCommit={flow.commitAmount}
      />
      {flow.error && <p role="alert" className="auth-error">{flow.error}</p>}
      <GrantedPlacementNote placement={placement} current={current} selected={flow.selected} tierAfter={flow.tierAfter} />
      {current >= 6 && <p className="auth-lead text-center">Ви на найвищому рівні. Більшого маркера немає.</p>}
      <p className="pe-hint place-footnote">
        Оплата разова й не залежить від кількості відгуків. Доплатити можна будь-коли. Загальну суму за розміщення бачать усі на карті.
        {placement && placement.payments.length > 0 && (
          <>
            {" "}
            <Button variant="link" className="text-xs" onClick={() => flow.setHistory(true)}>
              Мої платежі
            </Button>
          </>
        )}
      </p>
    </PlacementShell>
  );
};

const ReturnResult = ({ state, name, photo, placement, published, invoice, check, dismiss }: PlacementScreenTypes.ResultProps) => {
  if (state === "paid") return <Done name={name} photo={photo} tier={placement?.tier ?? 1} published={published} total={placement?.total} />;
  if (state === "failed") {
    return (
      <PlacementShell
        title="Оплата не пройшла"
        footer={
          <Button className="w-full" onClick={dismiss}>
            Спробувати ще раз
          </Button>
        }
      >
        <p role="alert" className="auth-error">
          Банк не підтвердив цей платіж.
        </p>
      </PlacementShell>
    );
  }
  if (state === "pending" || state === "created") {
    return (
      <PendingPlacement
        placement={placement} published={published} amount={invoice?.amount} recheck={invoice ? () => check(invoice) : undefined}
        openInvoice={state === "created" && invoice ? {
          id: invoice.id,
          onClosed: (result) => result.status === "success" ? check(invoice) : dismiss(),
        } : undefined}
      />
    );
  }
  return (
    <PlacementShell title="Перевіряємо оплату">
      {placement && published !== undefined && <CurrentPlacement tier={published ? placement.tier : 1} total={placement.total} />}
      <p role="status" className="auth-lead">Уточнюємо стан цього рахунку…</p>
      <Loader2 className="mx-auto size-5 animate-spin text-ink-muted" aria-hidden="true" />
    </PlacementShell>
  );
};

const Done = ({ name, photo, tier, published, total }: { name: string; photo: string; tier: PlacementTier; published?: boolean; total?: number }) => {
  const dotRef = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    if (!dotRef.current || reduced()) return;
    const tween = gsap.fromTo(dotRef.current, { scale: 0.5, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.6, ease: "back.out(2.2)" });
    return () => {
      tween.kill();
    };
  }, []);
  const size = Math.round(TIER_PX[tier - 1] * 1.8);
  return (
    <PlacementShell
      title="Оплату зараховано"
      footer={
        <div className="grid gap-2">
          {published && tier >= 2 && (
            <Button
              onClick={() => {
                closePlacement();
                const performer = getPerformers().find((person) => person.mine);
                if (performer) focusPerformerStore.set({ id: performer.id, at: Date.now() });
              }}
            >
              Показати на карті
            </Button>
          )}
          <Button variant="secondary" onClick={closePlacement}>
            Закрити
          </Button>
        </div>
      }
    >
      <div className="grid justify-items-center gap-3 py-2">
        <span ref={dotRef} className="place-dot place-dot-big" style={{ width: size, height: size, ...(photo ? { backgroundImage: `url(${photo})` } : null) }}>
          {!photo && <span className="text-lg font-semibold text-ink-muted">{name.trim().charAt(0) || "?"}</span>}
        </span>
        {published !== undefined && <CurrentPlacement tier={published ? tier : 1} total={total} />}
      </div>
    </PlacementShell>
  );
};
