import { describe, expect, it } from "vitest";
import { parseDraftValue } from "@/lib/requests/draft";

const draft = { text: "Манікюр у Києві", tags: [], files: [], budget: null, cityId: "kyiv", deadline: null, deadlineDate: null, channelOptIn: false };

describe("обмежена перевірка локальної чернетки", () => {
  it("відкидає пошкоджені теги, файли та надмірний текст", () => {
    expect(parseDraftValue(draft)).toEqual(draft);
    expect(parseDraftValue({ ...draft, tags: [null] })).toBeNull();
    expect(parseDraftValue({ ...draft, files: [{ id: -1 }] })).toBeNull();
    expect(parseDraftValue({ ...draft, text: "x".repeat(4001) })).toBeNull();
  });
});
