import { describe, expect, it } from "vitest";
import { specialistResults } from "@/lib/map/specialist-results";
import type { Performer } from "@/lib/map/types";

const person = (id: string, tags: string[], { cityId = "kyiv", online = false } = {}): Performer => ({
  id, tags, cityId, online, tier: 2, lat: 50, lng: 30, avatarIndex: 0, name: id, specialty: "", works: [], bio: "",
});

const a = person("a", ["branding"], { online: true });
const b = person("b", ["wordpress"], { cityId: "lviv" });
const c = person("c", []);
const performers = [c, b, a];
const filters = { requestTags: [], pickedTags: [], hasDescription: false, groups: [], cities: [], online: false, allPerformers: false };

describe("результати пошуку спеціалістів", () => {
  it("розрізняє нуль збігів, збіг і перегляд усіх, зі сталим порядком та без повторів", () => {
    const ids = (requestTags: string[]) => specialistResults([...performers, a], { ...filters, requestTags }).ids;
    expect(ids(["zapier"])).toEqual([]);
    expect(ids(["branding"])).toEqual(["a"]);
    expect(ids([])).toEqual(["a", "b", "c"]);
  });

  it("об'єднує ручні й автоматичні теги, рахує групи перед вибором і лишає вибрану порожню групу", () => {
    const result = specialistResults(performers, {
      ...filters, requestTags: ["branding"], pickedTags: ["wordpress"], groups: ["automation"], cities: ["kyiv"], online: true,
    });
    expect(result.ids).toEqual([]);
    expect(result.pool.map(({ id }) => id)).toEqual(["a"]);
    expect(result.groups.map(({ id, count }) => [id, count])).toEqual([["design", 1], ["automation", 0]]);
  });

  it("зберігає родинність і правило галузі та розрізняє нерозпізнаний опис", () => {
    const related = specialistResults(performers, { ...filters, requestTags: ["woocommerce", "branding", "ecommerce"] });
    expect(related.ids).toEqual(["a", "b"]);
    const unknown = specialistResults(performers, { ...filters, hasDescription: true });
    expect(unknown.unrecognized).toBe(true);
    expect(unknown.ids).toEqual(["a", "b", "c"]);
    expect(unknown.restricted).toBe(false);
  });

  it("за нуля збігів показує на карті всіх у порядку розміщення без дублів, не додаючи їх у видачу", () => {
    for (const conditions of [
      { requestTags: ["zapier"], cities: ["lviv"] },
      { requestTags: ["branding"], cities: ["lviv"] },
      { groups: ["design"], cities: ["lviv"], online: true },
    ]) {
      const result = specialistResults([...performers, b], { ...filters, ...conditions });
      expect(result.ids).toEqual([]);
      expect(result.people).toEqual([]);
      expect(result.background.map(({ id }) => id)).toEqual(["a", "b", "c"]);
    }
    expect(specialistResults(performers, { ...filters, requestTags: ["branding"] }).background).toEqual([]);
  });

  it("огляд усіх ігнорує теги та лишає ручні географічні умови", () => {
    const result = specialistResults(performers, { ...filters, allPerformers: true, requestTags: ["zapier"], cities: ["lviv"] });
    expect(result.ids).toEqual(["b"]);
  });
});
