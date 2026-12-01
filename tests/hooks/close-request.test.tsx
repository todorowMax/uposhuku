import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DealScreen } from "@/components/deals/deal-screen/deal-screen";
import { RequestMapCard } from "@/components/requests/request-map-card";
import { requestsStore } from "@/lib/auth/client";
import type { Deal } from "@/lib/deals/types";
import { mapRequestsStore, mapSelectedRequest } from "@/lib/feed/map-requests";
import type { MapRequest } from "@/lib/feed/types";
import type { PublishedRequest } from "@/lib/requests/types";

// «Закрити запит» поза доком (картка свого піна й завершена угода) та відгук, який бачить виконавець.

const request = { id: "r1", status: "open", text: "Зробити сайт" } as unknown as PublishedRequest;
const deal = { id: "d1", requestId: "r1", responseId: "x", performer: { id: "me-p", name: "Юлія", avatarIndex: 0, specialty: "", fop: false }, method: "direct", status: "completed", createdAt: "2026-11-20T10:00:00Z", number: "#E571", stages: [{ id: "s1", title: "Макет", amount: 1000, days: 5, status: "released" }] } as unknown as Deal;
const own = { id: "r1", own: true, text: "Зробити сайт", place: "Київ", tags: [], files: [], responses: 0, point: [30, 50], createdAt: "2026-11-20T10:00:00Z", budget: null, deadline: "Протягом тижня" } as unknown as MapRequest;

let patch: { ok: boolean };
let review: unknown;
const fetchMock = vi.fn(async (input: string, init?: RequestInit) => {
  if (init?.method === "PATCH") return patch.ok ? Response.json({ request: { ...request, status: "closed" } }) : Response.json({ detail: "Запит уже змінено" }, { status: 409 });
  return Response.json(String(input).startsWith("/api/reviews") ? { review } : {});
});

beforeEach(() => {
  patch = { ok: true };
  review = null;
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  requestsStore.set([request]);
  mapRequestsStore.set({ items: [own], performer: true, loaded: true });
  mapSelectedRequest.set("r1");
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const closeButton = () => screen.queryByRole("button", { name: "Закрити запит" });
const show = (role: "customer" | "performer", item: Deal = deal) => render(<DealScreen deal={item} role={role} open onOpenChange={vi.fn()} onChanged={vi.fn()} />);

describe("картка свого запиту на карті", () => {
  it("закриває запит і знімає пін", async () => {
    render(<RequestMapCard item={own} />);
    await act(async () => fireEvent.click(closeButton()!));
    expect(fetchMock).toHaveBeenCalledWith("/api/requests/r1", expect.objectContaining({ method: "PATCH", body: JSON.stringify({ status: "closed" }) }));
    expect(requestsStore.get()?.[0].status).toBe("closed");
    expect(mapRequestsStore.get().items).toHaveLength(0);
    expect(mapSelectedRequest.get()).toBeNull();
  });

  it("помилку показує, пін лишається", async () => {
    patch = { ok: false };
    render(<RequestMapCard item={own} />);
    await act(async () => fireEvent.click(closeButton()!));
    expect(screen.getByRole("alert").textContent).toBe("Запит уже змінено");
    expect(mapRequestsStore.get().items).toHaveLength(1);
    expect(mapSelectedRequest.get()).toBe("r1");
  });
});

describe("завершена угода", () => {
  it("замовник закриває свій відкритий запит прямо тут", async () => {
    show("customer");
    const button = await screen.findByRole("button", { name: "Закрити запит" });
    await act(async () => fireEvent.click(button));
    expect(requestsStore.get()?.[0].status).toBe("closed");
    expect(screen.getByText("Запит закрито.")).toBeTruthy();
    expect(closeButton()).toBeNull();
  });

  it("закритий раніше чи чужий запит блока не має", async () => {
    requestsStore.set([{ ...request, status: "closed" }]);
    show("customer");
    await screen.findByRole("button", { name: "Залишити відгук" });
    expect(closeButton()).toBeNull();
    expect(screen.queryByText("Запит закрито.")).toBeNull();
  });

  it("виконавець бачить отриманий відгук і не бачить кнопки закриття", async () => {
    review = { id: "rev", dealId: "d1", stars: 4, text: "Все вчасно" };
    show("performer");
    expect(await screen.findByText("Відгук замовника")).toBeTruthy();
    expect(screen.getByText("Все вчасно")).toBeTruthy();
    expect(screen.getByRole("img", { name: "4 з 5" })).toBeTruthy();
    expect(closeButton()).toBeNull();
  });

  it("без відгуку виконавцю нічого", async () => {
    show("performer");
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/reviews?dealId=d1", expect.anything()));
    expect(screen.queryByText("Відгук замовника")).toBeNull();
  });
});
