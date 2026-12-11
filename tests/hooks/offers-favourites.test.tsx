import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OffersPanel } from "@/components/requests/offers-panel";
import { offersCollapsedStore } from "@/lib/requests/offers";
import type { OfferResponse } from "@/lib/requests/types";
import type * as Store from "@/lib/store";

// Обрані в панелі пропозицій: стан показує сама кнопка-зірка, фільтр «Обрані» лишає тільки їх.

const state = vi.hoisted(() => ({ request: { id: "r1", status: "open" }, offers: [] as unknown[], declined: [] as unknown[] }));
vi.mock("@/lib/requests/offers", async () => {
  const { createStore } = await vi.importActual<typeof Store>("@/lib/store");
  const noop = () => undefined;
  return {
    focusPerformerStore: createStore(null),
    hoveredOfferStore: createStore(null),
    offersCollapsedStore: createStore(false),
    useActiveRequest: () => state.request,
    useOffers: () => ({ loading: false, error: false, retry: noop, offers: state.offers, declinedOffers: state.declined, pending: [], all: state.offers, revealPending: noop, statusError: null, shortlist: noop, unshortlist: noop, decline: noop, restore: noop, choose: noop }),
  };
});
vi.mock("@/lib/requests/side-panel", () => ({ useSidePanel: () => ({ kind: "offers" }) }));
vi.mock("@/lib/deals/client", () => ({ useDeals: () => [] }));
vi.mock("@/lib/requests/offer-status", () => ({ offerStatus: () => ({ kind: "new" }) }));
vi.mock("@/lib/profile/navigation", () => ({ useOpenProfile: () => vi.fn() }));
vi.mock("@/lib/ui/transitions", () => ({ enterLayer: () => ({ kill: vi.fn() }), revealItems: () => undefined }));
vi.mock("@/lib/ui/use-layer-exit", () => ({ useLayerExit: () => vi.fn() }));
vi.mock("@/lib/ui/use-panel-swipe", () => ({ usePanelSwipe: () => undefined }));
vi.mock("@/lib/telemetry/track", () => ({ EVENTS: {}, track: vi.fn() }));

const offer = (name: string, status: OfferResponse["status"]) =>
  ({ id: name, requestId: "r1", performerId: `me-${name}`, name, status, price: 100, days: 2, message: "Зроблю", rating: "—", specialty: "Дизайн", cityName: "Київ", promoted: false, avatarIndex: 0 }) as unknown as OfferResponse;

/** Панель щоразу починає згорнутою (ефект запиту), тож розгортаємо її кнопкою. */
const open = () => {
  const view = render(<OffersPanel />);
  fireEvent.click(screen.getByRole("button", { name: /Розгорнути пропозиції/ }));
  return view;
};
/** Radix перемикає вкладку на mousedown. */
const pickTab = (name: RegExp) => fireEvent.mouseDown(screen.getByRole("tab", { name }), { button: 0 });
const card = (name: string) => screen.queryByRole("article", { name: `Пропозиція: ${name}` });

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  offersCollapsedStore.set(true);
  state.offers = [offer("Анна", "shortlisted"), offer("Борис", "new")];
  state.declined = [offer("Віра", "declined")];
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("обрані пропозиції", () => {
  it("кнопка сама показує стан, окремої мітки над кнопками нема", () => {
    open();
    const on = screen.getByRole("button", { name: "В обраних, прибрати: Анна" });
    expect(on.getAttribute("aria-pressed")).toBe("true");
    expect(on.textContent).toBe("");
    expect(screen.getByRole("button", { name: "В обрані: Борис" }).getAttribute("aria-pressed")).toBe("false");
    expect(screen.queryAllByText("В обраних")).toHaveLength(0);
  });

  it("фільтр лишає тільки обрані й ховає «Відхилені», «Усі» повертає решту", () => {
    open();
    pickTab(/Обрані · 1/);
    expect(card("Анна")).not.toBeNull();
    expect(card("Борис")).toBeNull();
    expect(screen.queryByRole("button", { name: /Відхилені/ })).toBeNull();
    pickTab(/^Усі$/);
    expect(card("Борис")).not.toBeNull();
    expect(screen.getByRole("button", { name: /Відхилені/ })).toBeTruthy();
  });

  it("без обраних фільтра нема; останню прибрали під фільтром: порожній рядок із виходом до всіх", () => {
    const view = open();
    pickTab(/Обрані/);
    state.offers = [offer("Анна", "new"), offer("Борис", "new")];
    view.rerender(<OffersPanel />);
    expect(screen.getByText("Обраних пропозицій немає.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Показати всі" }));
    expect(card("Борис")).not.toBeNull();
    expect(screen.queryByRole("tab")).toBeNull();
  });
});
