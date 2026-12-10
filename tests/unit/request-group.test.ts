import { describe, expect, it } from "vitest";
import { pickRequestsByRid, requestRowMeta, requestRowTitle } from "@/lib/map/request-group";
import type { MapRequest } from "@/lib/feed/types";

const item = (id: string, extra: Partial<MapRequest> = {}) => ({ id, text: `текст ${id}`, place: "Київ", budget: null, own: false, ...extra }) as MapRequest;

describe("запити кластера", () => {
  it("беремо лише ті, що є в списку, без повторів, у порядку листків", () => {
    const items = [item("a"), item("b"), item("c")];
    expect(pickRequestsByRid(items, ["c", "a", "c", "zzz", undefined]).map((r) => r.id)).toEqual(["c", "a"]);
  });
  it("відфільтрований запит у кластер не потрапляє", () => {
    expect(pickRequestsByRid([item("a")], ["a", "b"])).toHaveLength(1);
  });
  it("назва: «Ваш запит» лише для own", () => {
    expect(requestRowTitle(item("a", { own: true }))).toBe("Ваш запит");
    expect(requestRowTitle(item("a", { place: "Львів" }))).toBe("Львів");
  });
  it("підпис: бюджет і початок тексту, довгий текст скорочується", () => {
    expect(requestRowMeta(item("a", { budget: "до 5 000 ₴", text: "Потрібен\n  майстер" }))).toBe("до 5 000 ₴ · Потрібен майстер");
    expect(requestRowMeta(item("a", { text: "x".repeat(200) }), 10)).toBe("xxxxxxxxx…");
    expect(requestRowMeta(item("a", { text: "ok" }))).toBe("ok");
  });
});
