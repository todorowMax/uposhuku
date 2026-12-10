import { describe, expect, it } from "vitest";
import { coverageDetails, offMapTags } from "@/lib/map/coverage";

const label = (id: string) => ({ logo: "Логотипи", site: "Сайти", seo: "Реклама" })[id] ?? id;

describe("offMapTags", () => {
  it("рахує людей, а не згадки: повтор тегу в одного профілю не додає", () => {
    expect(offMapTags([["logo", "logo", "site"], ["logo"]], label)).toEqual([
      { id: "logo", label: "Логотипи", count: 2 },
      { id: "site", label: "Сайти", count: 1 },
    ]);
  });

  it("при рівному числі йде за назвою, а не за порядком профілів", () => {
    expect(offMapTags([["site", "seo", "logo"]], label).map((tag) => tag.label)).toEqual(["Логотипи", "Реклама", "Сайти"]);
  });

  it("лишає лише топ за межею", () => {
    expect(offMapTags([["a"], ["a"], ["b"], ["c"]], (id) => id, 2)).toEqual([
      { id: "a", label: "a", count: 2 },
      { id: "b", label: "b", count: 1 },
    ]);
  });

  it("без людей порожньо; у результаті лише тег і число", () => {
    expect(offMapTags([], label)).toEqual([]);
    expect(Object.keys(offMapTags([["logo"]], label)[0] ?? {}).sort()).toEqual(["count", "id", "label"]);
  });
});

describe("coverageDetails", () => {
  it("пояснює поза картою й тегами, коли такі люди є", () => {
    const details = coverageDetails({ onMap: 2, hidden: 4, tags: 5 });
    expect(details.onMapNote).toContain("розміщення на карті");
    expect(details.offMapNote).toBe("Також на платформі зареєстровано ще 4 спеціалісти з опублікованим профілем, яких на карті немає.");
    expect(details.tagsTitle).not.toBeNull();
  });

  it("змінює форму слова за числом", () => {
    expect(coverageDetails({ onMap: 1, hidden: 1, tags: 0 }).offMapNote).toContain("ще 1 спеціаліст ");
    expect(coverageDetails({ onMap: 1, hidden: 5, tags: 0 }).offMapNote).toContain("ще 5 спеціалістів ");
  });

  it("коли всіх видно, лише пояснення карти, без блоку тегів і смужки", () => {
    const details = coverageDetails({ onMap: 6, hidden: 0, tags: 3 });
    expect(details.offMapNote).toBeNull();
    expect(details.tagsTitle).toBeNull();
    expect(details.onMapNote).not.toContain("смужки");
  });

  it("без тегів блок тегів не малюється", () => {
    expect(coverageDetails({ onMap: 2, hidden: 4, tags: 0 }).tagsTitle).toBeNull();
  });
});
