import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { useRespondingPerformers } from "@/components/maplibre/use-responding-performers";
import { NO_PORTRAIT, drawPortrait } from "@/lib/map/portrait";
import type { Performer } from "@/lib/map/types";
import type { OfferResponse } from "@/lib/requests/types";

class FakeImage {
  src = "";
  naturalWidth = 320;
  naturalHeight = 320;
  decode() {
    return Promise.resolve();
  }
}
beforeAll(() => vi.stubGlobal("Image", FakeImage));
// Без розмонтування хук дорендерюється вже після закриття jsdom («window is not defined»).
afterEach(cleanup);

/** Як віддає `/api/requests/<id>/responses`: номер 0 і своє фото. */
const response = (user: string, patch: Partial<OfferResponse> = {}): OfferResponse => ({
  id: `resp_r1_${user}`,
  requestId: "r1",
  performerId: `me-${user}`,
  name: "Bohdan",
  specialty: "UI/UX Designer",
  cityName: "Київ",
  avatarIndex: 0,
  photo: `/api/uploads/photos/${user}/a.jpg`,
  tier: 1,
  promoted: false,
  rating: "—",
  price: null,
  days: 4,
  message: "",
  createdAt: "2026-11-30T10:00:00.000Z",
  status: "new",
  ...patch,
});

const drawn = (index: number) => {
  const context = { save: vi.fn(), restore: vi.fn(), beginPath: vi.fn(), arc: vi.fn(), clip: vi.fn(), fill: vi.fn(), fillRect: vi.fn(), drawImage: vi.fn() };
  drawPortrait(context as unknown as CanvasRenderingContext2D, index, { x: 0, y: 0, radius: 10 });
  return context.drawImage.mock.calls.map(([image]) => (image as FakeImage).src);
};

const open = { id: "r1", status: "open" as const };
// Один і той самий масив, як зі стору карти: новий на кожен рендер ганяв би ефект хука без кінця.
const performers: Performer[] = [];

describe("useRespondingPerformers", () => {
  it("маркер того, хто відгукнувся без розміщення, малюється з його фото, а не з демо-атласу", async () => {
    const offers = { requestId: "r1", responses: [response("bohdan")] };
    const { result } = renderHook(() => useRespondingPerformers({ performers, activeRequest: open, offers }));
    await waitFor(() => expect(result.current).toHaveLength(1));
    const [person] = result.current;
    expect(person.avatarIndex).not.toBe(NO_PORTRAIT);
    expect(drawn(person.avatarIndex)).toEqual(["/api/uploads/photos/bohdan/a.jpg"]);
  });

  it("у двох різних людей різні портрети", async () => {
    const offers = { requestId: "r1", responses: [response("olha"), response("taras")] };
    const { result } = renderHook(() => useRespondingPerformers({ performers, activeRequest: open, offers }));
    await waitFor(() => expect(result.current).toHaveLength(2));
    expect(new Set(result.current.map((person) => person.avatarIndex)).size).toBe(2);
  });

  it("запит закрито або відгуки іншого запиту: нікого", async () => {
    const offers = { requestId: "r1", responses: [response("ira")] };
    const { result, rerender } = renderHook((activeRequest: { id: string; status: "open" | "closed" }) => useRespondingPerformers({ performers, activeRequest, offers }), { initialProps: open as { id: string; status: "open" | "closed" } });
    await waitFor(() => expect(result.current).toHaveLength(1));
    rerender({ id: "r1", status: "closed" });
    expect(result.current).toEqual([]);
    rerender({ id: "r2", status: "open" });
    expect(result.current).toEqual([]);
  });
});
