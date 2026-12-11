"use client";

import { Button } from "@/components/ui/button";
import { ClampedText } from "@/components/ui/clamped-text";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  ArrowUp,
  Check,
  ChevronDown,
  ChevronsRight,
  Loader2,
  MessageCircle,
  Wallet,
  Star,
  X,
} from "@/components/icons";
import { avatarBackground } from "@/lib/map/avatar-style";
import {
  focusPerformerStore,
  hoveredOfferStore,
  offersCollapsedStore,
  useActiveRequest,
  useOffers,
} from "@/lib/requests/offers";
import type { OfferResponse } from "@/lib/requests/types";
import { conversationsStore } from "@/lib/chat/client";
import { useDeals } from "@/lib/deals/client";
import { mapModeStore } from "@/lib/feed/map-requests";
import { offerStatus, type OfferStatus } from "@/lib/requests/offer-status";
import { proposeDealIntentStore } from "@/lib/requests/propose-work";
import { useSidePanel } from "@/lib/requests/side-panel";
import { useOpenProfile } from "@/lib/profile/navigation";
import { OffersLocked } from "@/components/requests/offers-locked";
import { requestCountsStore } from "@/lib/auth/client";
import { useStore } from "@/lib/store";
import { inboxOpenStore } from "@/components/chat/inbox/inbox-store";
import { usePanelSwipe } from "@/lib/ui/use-panel-swipe";
import { isPhoneViewport } from "@/lib/ui/media";
import { enterLayer, revealItems } from "@/lib/ui/transitions";
import { useLayerExit } from "@/lib/ui/use-layer-exit";
import { daysLabel, plural, priceLabel } from "@/lib/requests/format";
import { EVENTS, track } from "@/lib/telemetry/track";

const TIME = new Intl.DateTimeFormat("uk-UA", {
  hour: "2-digit",
  minute: "2-digit",
});

export const offersWord = (count: number) =>
  plural(count, "пропозиція", "пропозиції", "пропозицій");
const collapseOffers = () => offersCollapsedStore.set(true);

/** Вище стоять обрані й ті, кого замовник уже вибрав; решта за оплатою, як і було (сортування стабільне). */
const decisionRank = (offer: OfferResponse) => (offer.status === "chosen" ? 2 : offer.status === "shortlisted" ? 1 : 0);

/** Одна панель за раз: відгуки згортаються, відкривається месенджер із цим виконавцем. */
const openOfferChat = (offer: OfferResponse) => {
  track(EVENTS.chatOpened, { from: "offers" });
  offersCollapsedStore.set(true);
  inboxOpenStore.set({ conversationId: null, performerId: offer.performerId });
};

/** «Обрати»: статус на сервері, чат із виконавцем і те саме оформлення угоди, що в рядку угоди (виконавець у чаті відкриває його сам). */
const chooseOffer = (offer: OfferResponse, choose: (offer: OfferResponse) => Promise<boolean>) => {
  void choose(offer);
  proposeDealIntentStore.set(offer.performerId);
  openOfferChat(offer);
};

/**
 * Пропозиції виконавців праворуч, поки йде підбір: карта ліворуч
 * лишається вільною. Порядок — за оплатою розміщення, у платних позначка
 * «Просування». Нові не стрибають під рукою, а чекають за «+N нових».
 * Чат відкривається в цій самій панелі. На телефоні й вузькому екрані
 * панель — шторка знизу.
 */
export function OffersPanel() {
  const request = useActiveRequest();
  const mapMode = useStore(mapModeStore);
  const { kind } = useSidePanel();
  const requestOpen = request?.status === "open";
  /** Панель видно, лише коли вона вибрана: пропозиції живуть і тоді, коли праворуч стрічка запитів. */
  const open = requestOpen && kind === "offers" && mapMode === "performers";
  const collapsed = useStore(offersCollapsedStore);
  const {
    loading,
    error,
    needsPhone,
    retry,
    offers,
    declinedOffers,
    pending,
    all,
    revealPending,
    statusError,
    shortlist,
    unshortlist,
    decline,
    restore,
    choose,
  } = useOffers(requestOpen ? request : null);
  const deals = useDeals(request?.id);
  const conversations = useStore(conversationsStore);
  const counts = useStore(requestCountsStore);
  const [showDeclined, setShowDeclined] = useState(false);
  const [onlyFavourites, setOnlyFavourites] = useState(false);
  const panelRef = useRef<HTMLElement | null>(null);
  const [panelNode, setPanelNode] = useState<HTMLElement | null>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const known = useRef(new Set<string>());
  const setPanel = useCallback((node: HTMLElement | null) => {
    panelRef.current = node;
    setPanelNode(node);
  }, []);
  usePanelSwipe(panelNode, collapseOffers);
  const tabRef = useRef<HTMLButtonElement>(null);
  /** «Згорнути» в шапці: панель виходить до свого краю, фокус переходить на язичок. Свайп і відкриття чату згортають одразу. */
  const collapseWithExit = useLayerExit({
    layer: () => panelRef.current,
    edge: () => (isPhoneViewport() ? "bottom" : "right"),
    close: collapseOffers,
    returnFocusTo: () => tabRef.current,
  });

  // Інший запит — починаємо зі згорнутої панелі, щоб спершу була видна мапа.
  useEffect(() => {
    offersCollapsedStore.set(true);
    hoveredOfferStore.set(null);
    setShowDeclined(false);
    setOnlyFavourites(false);
    known.current = new Set();
  }, [request?.id]);

  useEffect(() => {
    if (collapsed || !open) hoveredOfferStore.set(null);
  }, [collapsed, open]);

  // Панель знімає шлюз, коли запит закрито: стан не лишаємо від неї до наступного запиту.
  useEffect(
    () => () => {
      offersCollapsedStore.set(true);
      hoveredOfferStore.set(null);
    },
    [],
  );

  // Замовник відкрив пропозиції: скільки там було, коли зайшов.
  const panelShown = open && !collapsed;
  useEffect(() => {
    if (panelShown) track(EVENTS.offersPanelOpened, { count: offers.length });
    // Рахуємо відкриття, а не кожну нову пропозицію.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panelShown]);

  // Панель виїжджає збоку (на телефоні — знизу), коли з'являється або розгортається.
  useLayoutEffect(() => {
    if (!panelRef.current) return;
    const tween = enterLayer(panelRef.current, isPhoneViewport() ? "bottom" : "right");
    return () => {
      tween.kill();
    };
  }, [open, collapsed]);

  // Нові картки проявляються по черзі, старі стоять на місці.
  useLayoutEffect(() => {
    const body = bodyRef.current;
    if (!body) return;
    const fresh = [
      ...body.querySelectorAll<HTMLElement>("[data-offer]"),
    ].filter((card) => !known.current.has(card.dataset.offer ?? ""));
    for (const card of fresh) known.current.add(card.dataset.offer ?? "");
    if (!fresh.length) return;
    return revealItems(fresh);
  }, [offers, panelShown, onlyFavourites]);

  if (!open || !request) return null;

  // Без номера список не завантажуємо; кількість відгуків (без змісту) віддає список запитів.
  const total = needsPhone ? counts[request.id] ?? 0 : all.length;
  const favourites = offers.filter((offer) => offer.status === "shortlisted");
  const showFilter = favourites.length > 0 || onlyFavourites;
  const filter = onlyFavourites ? "favourites" : "all";
  const listed = onlyFavourites ? favourites : [...offers].sort((a, b) => decisionRank(b) - decisionRank(a));

  if (collapsed) {
    return (
      <Button
        ref={tabRef}
        variant="bare"
        onClick={() => offersCollapsedStore.set(false)}
        className="offers-tab glass-panel"
        aria-label={`Розгорнути пропозиції: ${total}`}
      >
        <Wallet className="size-4" />
        Пропозиції
        {(needsPhone ? total : offers.length) > 0 && (
          <span className="filter-all-badge">{needsPhone ? total : offers.length}</span>
        )}
        {pending.length > 0 && (
          <span className="offers-tab-new">
            +{pending.length} {plural(pending.length, "нова", "нові", "нових")}
          </span>
        )}
        <ChevronDown
          className="size-4 lg:hidden"
          style={{ rotate: "180deg" }}
        />
      </Button>
    );
  }

  return (
    <aside
      ref={setPanel}
      aria-label="Пропозиції виконавців"
      className="offers-panel glass-panel"
      onPointerLeave={() => hoveredOfferStore.set(null)}
      onBlurCapture={(event) => {
        if (
          !event.currentTarget.contains(event.relatedTarget as Node | null) &&
          !event.currentTarget.matches(":hover")
        ) {
          hoveredOfferStore.set(null);
        }
      }}
    >
      {
        <>
          <span className="offers-grip" aria-hidden />
          <header className="offers-header">
            <div className="min-w-0">
              <h2 className="flex items-center gap-2 text-[16px] font-semibold text-ink">
                Пропозиції
                {total > 0 && <span className="filter-all-badge">{total}</span>}
              </h2>
              <p className="offers-header-note">
                Вище ті, хто оплатив розміщення
              </p>
            </div>
            <Button
              variant="icon"
              onClick={collapseWithExit}
              aria-label="Згорнути пропозиції"
              className="-mr-1.5"
            >
              <ChevronsRight className="hidden size-4 lg:block" />
              <ChevronDown className="size-4 lg:hidden" />
            </Button>
          </header>

          <div ref={bodyRef} className="offers-body offers-list">
            {pending.length > 0 && !onlyFavourites && (
              <button
                type="button"
                onClick={revealPending}
                className="offers-new"
              >
                <ArrowUp className="size-3.5" />+{pending.length}{" "}
                {plural(pending.length, "нова", "нові", "нових")}
              </button>
            )}

            {loading && (
              <div role="status" aria-label="Завантажуємо пропозиції" className="grid justify-items-center py-10">
                <Loader2 className="size-5 animate-spin text-ink-muted" />
              </div>
            )}

            {error && (
              <div role="alert" className="offers-empty">
                <p>Не вдалося завантажити пропозиції.</p>
                <Button variant="secondary" onClick={retry} className="w-auto">
                  Спробувати ще
                </Button>
              </div>
            )}

            {needsPhone && <OffersLocked count={total} />}

            {!loading && !error && !needsPhone && offers.length === 0 && pending.length === 0 && (
              <div className="offers-empty">
                <span aria-hidden className="request-live-dot" />
                <p>
                  Чекаємо на перші відгуки. Виконавці з потрібними навичками вже
                  бачать запит, пропозиції з ціною з'являтимуться тут.
                </p>
              </div>
            )}

            {statusError && (
              <p role="alert" className="auth-error">
                {statusError}
              </p>
            )}

            {/* Обгортка стоїть завжди, щоб поява фільтра не перестворювала картки й не губила фокус. */}
            <Tabs value={filter} onValueChange={(next) => setOnlyFavourites(next === "favourites")} className="grid-cols-1 gap-2.5">
              {showFilter && (
                <TabsList variant="segmented" aria-label="Які пропозиції показати">
                  <TabsTrigger value="all">Усі</TabsTrigger>
                  <TabsTrigger value="favourites">Обрані · {favourites.length}</TabsTrigger>
                </TabsList>
              )}
              {/* Без вкладок це звичайний список, а не панель вкладки. */}
              <TabsContent value={filter} className="grid grid-cols-1 gap-2.5" {...(showFilter ? {} : { role: undefined, "aria-labelledby": undefined, tabIndex: undefined })}>
                {listed.map((offer) => (
                  <OfferCard
                    key={offer.id}
                    offer={offer}
                    status={offerStatus(offer, deals, conversations)}
                    onChat={() => openOfferChat(offer)}
                    onChoose={() => chooseOffer(offer, choose)}
                    onShortlist={() => void (offer.status === "shortlisted" ? unshortlist(offer) : shortlist(offer))}
                    onDecline={() => void decline(offer)}
                  />
                ))}
                {onlyFavourites && listed.length === 0 && (
                  <div className="offers-empty">
                    <p>Обраних пропозицій немає.</p>
                    <Button variant="quiet" onClick={() => setOnlyFavourites(false)}>
                      Показати всі
                    </Button>
                  </div>
                )}
              </TabsContent>
            </Tabs>

            {!onlyFavourites && declinedOffers.length > 0 && (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => setShowDeclined((value) => !value)}
                  aria-expanded={showDeclined}
                  className="offers-declined-toggle"
                >
                  Відхилені · {declinedOffers.length}
                  <ChevronDown
                    className="size-3.5 transition-transform"
                    style={{ rotate: showDeclined ? "180deg" : "0deg" }}
                  />
                </button>
                {showDeclined &&
                  declinedOffers.map((offer) => (
                    <div key={offer.id} className="offers-declined-row">
                      <span className="min-w-0 truncate">
                        {offer.name} · {priceLabel(offer.price)}
                      </span>
                      <button
                        type="button"
                        onClick={() => void restore(offer)}
                        className="auth-link text-[12px]"
                      >
                        Повернути
                      </button>
                    </div>
                  ))}
              </div>
            )}
          </div>
        </>
      }
    </aside>
  );
}

function OfferCard({
  offer,
  status,
  onChat,
  onChoose,
  onShortlist,
  onDecline,
}: {
  offer: OfferResponse;
  status: OfferStatus;
  onChat: () => void;
  onChoose: () => void;
  onShortlist: () => void;
  onDecline: () => void;
}) {
  const openProfile = useOpenProfile();
  const favourite = offer.status === "shortlisted";
  const highlightOnMap = () =>
    hoveredOfferStore.set({
      requestId: offer.requestId,
      performerId: offer.performerId,
    });
  useEffect(
    () => () => {
      const current = hoveredOfferStore.get();
      if (
        current?.requestId === offer.requestId &&
        current.performerId === offer.performerId
      )
        hoveredOfferStore.set(null);
    },
    [offer.requestId, offer.performerId],
  );
  const showOnMap = () => {
    focusPerformerStore.set({
      id: offer.performerId,
      at: Date.now(),
      toggle: true,
    });
    if (isPhoneViewport()) offersCollapsedStore.set(true);
  };
  return (
    <article
      data-offer={offer.id}
      className="offer-card"
      aria-label={`Пропозиція: ${offer.name}`}
      onPointerEnter={highlightOnMap}
      onFocusCapture={highlightOnMap}
      onClick={(event) => {
        if (
          (event.target as HTMLElement).closest(
            "button, a, input, select, textarea",
          )
        )
          return;
        showOnMap();
      }}
    >
      <div className="flex items-start gap-3">
        <button
          type="button"
          onClick={showOnMap}
          aria-label={`Показати ${offer.name} на карті`}
          className="shrink-0 rounded-full"
        >
          <span aria-hidden className="offer-avatar" style={avatarBackground(offer, 42)} />
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => openProfile(offer.performerId)}
              className="truncate text-left text-[14px] font-semibold text-ink underline-offset-4 hover:underline"
              aria-label={`Профіль: ${offer.name}`}
            >
              {offer.name}
            </button>
            {offer.rating !== "—" && (
              <span className="inline-flex shrink-0 items-center gap-0.5 text-[12px] text-ink-muted">
                <Star className="size-3 fill-current" />
                {offer.rating}
              </span>
            )}
            {offer.promoted && (
              <span className="offer-promoted">Просування</span>
            )}
          </div>
          <p className="truncate text-[12px] text-ink-muted">
            {offer.specialty} · {offer.cityName}
          </p>
        </div>
        {status.kind !== "deal" && (
          <Button
            variant="icon"
            onClick={onShortlist}
            aria-pressed={favourite}
            aria-label={`${favourite ? "В обраних, прибрати" : "В обрані"}: ${offer.name}`}
            className={favourite ? "shrink-0 text-ink" : "shrink-0"}
          >
            <Star className={favourite ? "size-5 fill-current" : "size-5"} />
          </Button>
        )}
      </div>

      <p className="mt-3 flex items-baseline gap-2">
        <span
          className={
            offer.price === null
              ? "text-[14px] font-semibold text-ink"
              : "text-[18px] font-semibold tabular-nums text-ink"
          }
        >
          {priceLabel(offer.price)}
        </span>
        <span className="text-[12px] text-ink-muted">
          за {daysLabel(offer.days)}
        </span>
      </p>
      <ClampedText text={offer.message} moreLabel="Показати повністю" className="mt-1.5 text-[13px] leading-snug text-ink/85" />

      {offer.status === "chosen" && (
        <div className="offer-status">
          <Check className="size-3.5" />
          Обрано
        </div>
      )}

      {status.kind !== "new" && (
        <div className="offer-status">
          {status.kind === "deal" ? <Check className="size-3.5" /> : <MessageCircle className="size-3.5" />}
          {status.kind === "deal" ? status.label : "Чат відкрито"}
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        {status.kind === "deal" ? (
          <Button variant="offer" onClick={onChat}>
            <MessageCircle className="size-4" />
            Відкрити угоду
          </Button>
        ) : (
          <>
            <Button variant="offer" onClick={onChoose}>
              <Check className="size-4" />
              Обрати
            </Button>
            <Button variant="quiet" onClick={onChat}>
              <MessageCircle className="size-4" />
              {status.kind === "chat" ? "Відкрити чат" : "Написати"}
            </Button>
          </>
        )}
        {status.kind !== "deal" && (
          <Button
            variant="quiet"
            onClick={() => {
              track(EVENTS.offerRejected);
              onDecline();
            }}
            aria-label={`Відхилити пропозицію ${offer.name}`}
            className="ml-auto"
          >
            <X className="size-4" />
            <span className="sr-only sm:not-sr-only">Відхилити</span>
          </Button>
        )}
      </div>
    </article>
  );
}
