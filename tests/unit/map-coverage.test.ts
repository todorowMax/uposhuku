import { describe, expect, it } from "vitest";
import { coverageLabel, coverageSplit } from "@/lib/map/coverage";

describe("coverageLabel", () => {
  it("каже, скільки на карті з усіх", () => {
    expect(coverageLabel({ onMap: 6, total: 25, matching: null })).toEqual({ text: "На карті 6 із 25 спеціалістів", hidden: 19, share: 6 / 25 });
  });

  it("з фільтрами додає, скільки підходить", () => {
    expect(coverageLabel({ onMap: 6, total: 25, matching: 3 })?.text).toBe("Підходять 3 · на карті 6 із 25 спеціалістів");
  });

  it("не плутає форми множини", () => {
    expect(coverageLabel({ onMap: 1, total: 21, matching: null })?.text).toBe("На карті 1 із 21 спеціаліста");
    expect(coverageLabel({ onMap: 2, total: 3, matching: null })?.text).toBe("На карті 2 із 3 спеціалістів");
  });

  it("коли всі на карті, пише коротко й без «ще»", () => {
    expect(coverageLabel({ onMap: 6, total: 6, matching: null })).toMatchObject({ text: "6 спеціалістів на карті", hidden: 0 });
    expect(coverageLabel({ onMap: 6, total: 0, matching: null })?.hidden).toBe(0);
  });

  it("порожнім не показується", () => {
    expect(coverageLabel({ onMap: 0, total: 0, matching: null })).toBeNull();
  });
});

describe("coverageSplit", () => {
  it("лишає видимими обидві половини, поки є й ті, й ті", () => {
    expect(coverageSplit(1 / 120)).toBeGreaterThan(0.05);
    expect(coverageSplit(119 / 120)).toBeLessThan(0.95);
    expect(coverageSplit(0.3)).toBe(0.3);
  });

  it("усі на карті — вся смужка синя, нікого — жодної синьої частини", () => {
    expect(coverageSplit(1)).toBe(1);
    expect(coverageSplit(0)).toBe(0);
  });
});
