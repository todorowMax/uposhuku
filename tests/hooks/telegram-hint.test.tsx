import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Рух підміняємо на межі: вихід тоста завершуємо одразу.
vi.mock("@/lib/ui/transitions", () => ({
  enterLayer: () => ({ kill: () => undefined }),
  exitLayer: (_target: unknown, _edge: string, done: () => void) => {
    done();
    return { kill: () => undefined };
  },
}));
vi.mock("@/lib/realtime/client", () => ({ onRealtimeEvent: vi.fn(() => () => undefined), startPolling: vi.fn(() => () => undefined) }));
vi.mock("@/lib/telemetry/track", () => ({ EVENTS: {}, track: vi.fn() }));

import { TelegramHint } from "@/components/account/telegram-hint/telegram-hint";
import { SUCCESS_MS } from "@/components/account/telegram-hint/use-telegram-hint";
import { writeConsent } from "@/kit/telemetry/client";
import { readHint, wantsHint, writeHint } from "@/lib/telegram/hint";
import { loadTelegram, loadTelegramFor, startTelegramLink, telegramStore } from "@/lib/telegram/link-client";
import { onRealtimeEvent, startPolling } from "@/lib/realtime/client";
import { useTelegramMissing, useTelegramStatus } from "@/lib/telegram/use-telegram";

const BOT = "https://t.me/bot?start=x";
let server: { available: boolean; linked: boolean };
let status: number;
const fetchMock = vi.fn(async (_input: string, init?: RequestInit) => {
  if (init?.method === "POST") return Response.json({ url: BOT });
  return status === 200 ? Response.json({ ...server, username: null, blocked: false }) : new Response("", { status });
});
const open = vi.fn(() => null);

beforeEach(async () => {
  server = { available: true, linked: false };
  status = 200;
  localStorage.clear();
  fetchMock.mockClear();
  open.mockClear();
  vi.mocked(startPolling).mockClear();
  vi.mocked(onRealtimeEvent).mockClear();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("open", open);
  writeConsent("denied");
  await loadTelegramFor(null);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const toast = () => screen.queryByRole("region", { name: "Сповіщення в Telegram" });
const show = async (userId = "u1") => {
  await loadTelegramFor(userId);
  return render(<TelegramHint userId={userId} />);
};

describe("підказка про Telegram", () => {
  it("показується новому акаунту, переживає перезавантаження, а після хрестика не повертається", async () => {
    expect(wantsHint({ id: "u1" })).toBe(false);
    expect(wantsHint({ id: "u1", isNew: true })).toBe(true);
    const first = await show();
    expect(toast()).not.toBeNull();
    expect(readHint("u1")).toBe("pending");
    first.unmount();
    expect(wantsHint({ id: "u1" })).toBe(true);
    const second = await show();
    fireEvent.click(screen.getByRole("button", { name: "Закрити" }));
    expect(toast()).toBeNull();
    expect(readHint("u1")).toBe("dismissed");
    second.unmount();
    await show();
    expect(toast()).toBeNull();
  });

  it("закривається Escape зсередини", async () => {
    await show();
    fireEvent.keyDown(screen.getByRole("switch"), { key: "Escape" });
    expect(toast()).toBeNull();
    expect(readHint("u1")).toBe("dismissed");
  });

  it("чекає, поки на банер згоди не відповіли", async () => {
    localStorage.clear();
    await show();
    expect(toast()).toBeNull();
    act(() => writeConsent("granted"));
    expect(toast()).not.toBeNull();
  });

  it("без бота на сервері, з невідомим чи вже підключеним станом її немає", async () => {
    server = { available: false, linked: false };
    (await show("a")).unmount();
    expect(readHint("a")).toBe("pending");
    status = 500;
    await loadTelegramFor(null);
    await show("b");
    expect(toast()).toBeNull();
    cleanup();
    status = 200;
    server = { available: true, linked: true };
    await show("c");
    expect(toast()).toBeNull();
    expect(readHint("c")).toBe("dismissed");
  });

  it("перемикач відкриває бота й дає посилання; вимкнення скасовує", async () => {
    await show();
    expect(startPolling).not.toHaveBeenCalled();
    await act(async () => fireEvent.click(screen.getByRole("switch")));
    expect(open).toHaveBeenCalledWith(BOT, "_blank", "noopener");
    expect(screen.getByText("Чекаємо підтвердження")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Відкрити Telegram" }).getAttribute("href")).toBe(BOT);
    expect(startPolling).toHaveBeenCalled();
    act(() => void fireEvent.click(screen.getByRole("switch")));
    expect(screen.queryByText("Чекаємо підтвердження")).toBeNull();
    expect(screen.queryByRole("link", { name: "Відкрити Telegram" })).toBeNull();
  });

  it("скасоване до відповіді сервера підключення вікна не відкриває", async () => {
    await show();
    let answer: (response: Response) => void = () => undefined;
    fetchMock.mockImplementationOnce(() => new Promise<Response>((resolve) => (answer = resolve)));
    act(() => void fireEvent.click(screen.getByRole("switch")));
    act(() => void fireEvent.click(screen.getByRole("switch")));
    await act(async () => answer(Response.json({ url: BOT })));
    expect(open).not.toHaveBeenCalled();
    expect(telegramStore.get().waiting).toBe(false);
  });

  it("після Start пише «Підключено» й закривається сама", async () => {
    await show();
    await act(() => startTelegramLink());
    vi.useFakeTimers();
    server = { available: true, linked: true };
    await act(() => loadTelegram());
    expect(screen.getByText("Підключено")).toBeTruthy();
    act(() => void vi.advanceTimersByTime(SUCCESS_MS));
    expect(toast()).toBeNull();
    expect(readHint("u1")).toBe("dismissed");
  });

  it("показує помилку підключення", async () => {
    await show();
    fetchMock.mockResolvedValueOnce(Response.json({ detail: "Спробуйте згодом" }, { status: 503 }));
    await act(async () => fireEvent.click(screen.getByRole("switch")));
    expect(screen.getByText("Спробуйте згодом")).toBeTruthy();
  });

  it("непрацююче сховище її не ламає", () => {
    const broken = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(readHint("u1")).toBeNull();
    broken.mockRestore();
    writeHint("u1", "pending");
    expect(readHint("u1")).toBe("pending");
  });
});

const Probe = ({ userId }: { userId: string | null }) => {
  useTelegramStatus(userId);
  return <p>{useTelegramMissing() ? "точка" : "без точки"}</p>;
};

describe("червона точка", () => {
  it("гість запиту не робить і точки не має", async () => {
    render(<Probe userId={null} />);
    await act(async () => {});
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByText("без точки")).toBeTruthy();
  });

  it("є, поки не підключено, зникає за подією бота й після виходу; опитування немає", async () => {
    const view = render(<Probe userId="u1" />);
    await act(async () => {});
    expect(screen.getByText("точка")).toBeTruthy();
    server = { available: true, linked: true };
    await act(async () => vi.mocked(onRealtimeEvent).mock.calls.at(-1)![1]());
    expect(screen.getByText("без точки")).toBeTruthy();
    server = { available: true, linked: false };
    await act(() => loadTelegram());
    view.rerender(<Probe userId={null} />);
    await act(async () => {});
    expect(screen.getByText("без точки")).toBeTruthy();
    expect(startPolling).not.toHaveBeenCalled();
  });

  it("немає без бота на сервері й коли стан не прочитано", async () => {
    server = { available: false, linked: false };
    render(<Probe userId="u1" />);
    await act(async () => {});
    expect(screen.getByText("без точки")).toBeTruthy();
    status = 500;
    cleanup();
    await loadTelegramFor(null);
    render(<Probe userId="u2" />);
    await act(async () => {});
    expect(screen.getByText("без точки")).toBeTruthy();
  });
});
