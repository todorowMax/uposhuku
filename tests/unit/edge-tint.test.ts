import { describe, expect, it } from "vitest";
import { edgeTint } from "@/lib/maplibre/edge-tint";

describe("edgeTint", () => {
  it("космос, коли весь край поза Землею", () => {
    expect(edgeTint([false, false, false])).toBe("space");
  });

  it("космос, коли поза Землею більшість точок (по кутах край глобуса загинається)", () => {
    expect(edgeTint([false, true, false])).toBe("space");
  });

  it("мапа, коли більшість точок на поверхні", () => {
    expect(edgeTint([true, true, false])).toBe("map");
    expect(edgeTint([true, true, true])).toBe("map");
  });
});
