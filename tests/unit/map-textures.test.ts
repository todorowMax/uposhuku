import { describe, expect, it } from "vitest";
import { buildMapStyle } from "@/lib/maplibre/style";
import { corners, STATIC_MAP } from "@/lib/maplibre/static";

const origin = "https://local.test";
describe("перший кадр карти", () => {
  it.each([
    [375, 2, "-compact"], [375, 3, "-compact"], [768, 2, ""], [1440, 1, ""], [720, 3, ""],
  ] as const)("ширина %d, DPR %d, тільки одна пара текстур", (width, dpr, suffix) => {
    const { sources } = buildMapStyle(origin, { width, dpr });
    const images = Object.values(sources).filter((source) => source.type === "image");
    expect(images).toEqual(["world", "region"].map((id) => ({
      type: "image", url: `${origin}/map/${id}${suffix}.webp`, coordinates: corners(STATIC_MAP[id as keyof typeof STATIC_MAP]),
    })));
  });
  it("редактор профілю без розміру лишає детальні оригінали", () => {
    expect(buildMapStyle(origin).sources.region).toHaveProperty("url", origin + "/map/region.webp");
  });
});
