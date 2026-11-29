import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createOfferNotifications } from "@/lib/offer-notifications";

const mocks = vi.hoisted(() => ({
  session: { status: "user", user: { id: "customer" } },
  prefs: { kinds: { offers: true }, quietHours: false },
  notifyUser: vi.fn(),
  soundEnabled: vi.fn(),
  playSound: vi.fn(),
}));

vi.mock("@/lib/auth/client", () => ({ sessionStore: { get: () => mocks.session } }));
vi.mock("@/lib/notifications", () => ({
  prefsStore: { get: () => mocks.prefs },
  notifyUser: mocks.notifyUser,
}));
vi.mock("@/lib/offer-sound", () => ({ offerSoundEnabled: mocks.soundEnabled, playOfferSound: mocks.playSound }));

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-29T13:00:00Z"));
  vi.clearAllMocks();
  mocks.session.user.id = "customer";
  mocks.prefs.kinds.offers = true;
  mocks.prefs.quietHours = false;
  mocks.soundEnabled.mockReturnValue(true);
  const store = new Map<string, string>();
  vi.stubGlobal("window", globalThis);
  vi.stubGlobal("document", { hidden: true });
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, value),
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("new offer notifications", () => {
  it("batches a burst, delivers pending offers after the cooldown and stays quiet when none arrive", () => {
    const queue = createOfferNotifications("customer");
    queue.enqueue("one");
    queue.enqueue("two");
    queue.enqueue("two");
    vi.advanceTimersByTime(1000);
    expect(mocks.notifyUser).toHaveBeenCalledExactlyOnceWith(
      "Нові відгуки",
      "Нових відгуків: 2. Перегляньте їх у Findlyfy.",
      { tag: "findlyfy-offers", silent: true },
    );
    expect(mocks.playSound).toHaveBeenCalledTimes(1);

    queue.enqueue("one");
    queue.enqueue("three");
    queue.enqueue("four");
    vi.advanceTimersByTime(29_999);
    expect(mocks.notifyUser).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(351);
    expect(mocks.notifyUser).toHaveBeenCalledTimes(2);
    expect(mocks.playSound).toHaveBeenCalledTimes(2);

    vi.advanceTimersByTime(60_000);
    expect(mocks.notifyUser).toHaveBeenCalledTimes(2);
    queue.enqueue("five");
    vi.advanceTimersByTime(1000);
    expect(mocks.notifyUser).toHaveBeenLastCalledWith(
      "Новий відгук",
      "Виконавець відгукнувся на ваш запит.",
      { tag: "findlyfy-offers", silent: true },
    );
  });

  it("reuses the same cooldown and acknowledges the same response only once across tabs", () => {
    const firstTab = createOfferNotifications("customer");
    const secondTab = createOfferNotifications("customer");
    firstTab.enqueue("one");
    secondTab.enqueue("one");
    secondTab.enqueue("another");
    vi.advanceTimersByTime(1000);
    expect(mocks.notifyUser).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(30_350);
    expect(mocks.notifyUser).toHaveBeenCalledTimes(2);
    expect(mocks.notifyUser).toHaveBeenLastCalledWith("Новий відгук", expect.any(String), expect.any(Object));
  });

  it("honors disabling the sound after an offer arrives and keeps the visual notification", () => {
    const queue = createOfferNotifications("customer");
    queue.enqueue("one");
    mocks.soundEnabled.mockReturnValue(false);
    vi.advanceTimersByTime(1000);
    expect(mocks.playSound).not.toHaveBeenCalled();
    expect(mocks.notifyUser).toHaveBeenCalledTimes(1);
  });

  it("keeps the notification silent during Kyiv quiet hours", () => {
    vi.setSystemTime(new Date("2026-11-29T22:00:00Z"));
    mocks.prefs.quietHours = true;
    const queue = createOfferNotifications("customer");
    queue.enqueue("one");
    vi.advanceTimersByTime(1000);
    expect(mocks.playSound).not.toHaveBeenCalled();
    expect(mocks.notifyUser).toHaveBeenCalledTimes(1);
  });

  it("drops a batch if offers were disabled or the active account changed", () => {
    const queue = createOfferNotifications("customer");
    queue.enqueue("one");
    mocks.prefs.kinds.offers = false;
    vi.advanceTimersByTime(1000);
    mocks.prefs.kinds.offers = true;
    queue.enqueue("two");
    mocks.session.user.id = "someone-else";
    vi.advanceTimersByTime(1000);
    expect(mocks.notifyUser).not.toHaveBeenCalled();
    expect(mocks.playSound).not.toHaveBeenCalled();
  });
});
