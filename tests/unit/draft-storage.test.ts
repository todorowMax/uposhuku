import { afterEach, describe, expect, it, vi } from "vitest";
import { clearDraft, deleteStoredDraft, loadDraft, openStoredDraft, readDraftStorage, saveDraft, writeDraft } from "@/lib/requests/draft";
import { parseDraftValue } from "@/lib/requests/draft-value";

const draft = { text: "Манікюр у Києві", tags: [], files: [], budget: null, cityId: "kyiv", deadline: null, deadlineDate: null, channelOptIn: false };

const stubStorage = (initial: string | null = null) => {
  let raw = initial;
  const getItem = vi.fn(() => raw);
  const setItem = vi.fn((_key: string, value: string) => { raw = value; });
  vi.stubGlobal("window", { localStorage: { getItem, setItem } });
  return { getItem, setItem, raw: () => raw };
};

const open = (draft: Parameters<typeof saveDraft>[0], index: number) => {
  const source = { draft, fromLink: true };
  return openStoredDraft(loadDraft(), null, { sourceId: `rdl_${index.toString(16).padStart(16, "0")}`, source, normalized: source });
};

afterEach(() => vi.unstubAllGlobals());

describe("обмежена перевірка локальної чернетки", () => {
  it("відкидає пошкоджені теги, файли та надмірний текст", () => {
    expect(parseDraftValue(draft)).toEqual(draft);
    expect(parseDraftValue({ ...draft, tags: [null] })).toBeNull();
    expect(parseDraftValue({ ...draft, files: [{ id: -1 }] })).toBeNull();
    expect(parseDraftValue({ ...draft, text: "x".repeat(4001) })).toBeNull();
  });

  it("читає обидві старі копії та зберігає їх разом при першій зміні", () => {
    const previous = { ...draft, text: "Попередній запит", budget: 2400 };
    const storage = stubStorage(JSON.stringify({ draft, pending: false, imported: true, previous: { draft: previous, remote: true } }));
    expect(readDraftStorage()).toMatchObject({ kind: "ready", drafts: [{ draft, imported: true }, { draft: previous, remote: true }] });
    expect(saveDraft({ ...draft, text: "Змінений запит" }, false)).toBe(true);
    expect(storage.setItem).toHaveBeenCalledOnce();
    expect(JSON.parse(storage.raw()!)).toMatchObject({ version: 1, drafts: [{ draft: { text: "Змінений запит" }, imported: true }, { draft: previous, remote: true }] });
  });

  it("не затирає пошкоджене значення звичайним автозбереженням", () => {
    const storage = stubStorage('{"draft":{"text":"Старий текст"},"pending":false}');
    expect(saveDraft(draft, false)).toBe(false);
    expect(storage.setItem).not.toHaveBeenCalled();
  });

  it("межа кількості не витісняє жодної чернетки", () => {
    const storage = stubStorage();
    for (let index = 1; index <= 20; index++) expect(open(draft, index)).toHaveProperty("state");
    const before = storage.raw();
    expect(open(draft, 21)).toEqual({ error: "limit" });
    expect(storage.raw()).toBe(before);
    expect(readDraftStorage().drafts).toHaveLength(20);
  });

  it("ліміт UTF-8 розміру перевіряється до запису", () => {
    const storage = stubStorage();
    const large = { ...draft, text: "界".repeat(4000), tags: Array.from({ length: 30 }, (_, index) => ({ id: String(index), label: "界".repeat(200) })) };
    for (let index = 1; index <= 8; index++) expect(open(large, index)).toHaveProperty("state");
    const before = storage.raw();
    expect(open(large, 9)).toEqual({ error: "limit" });
    expect(storage.raw()).toBe(before);
    expect(readDraftStorage().drafts).toHaveLength(8);
  });

  it("відхиляє застарілу ревізію та зміни між двома читаннями", () => {
    const storage = stubStorage();
    expect(saveDraft(draft, false)).toBe(true);
    const stale = loadDraft();
    const edited = { ...draft, text: "Правки в іншій вкладці" };
    expect(saveDraft(edited, false)).toBe(true);
    expect(writeDraft(draft, stale)).toEqual({ error: "stale" });
    expect(openStoredDraft(stale, { draft }, { id: stale!.id })).toEqual({ error: "stale" });
    const current = loadDraft();
    storage.getItem.mockReturnValueOnce(storage.raw()).mockReturnValueOnce("changed by another tab");
    expect(writeDraft(draft, current)).toEqual({ error: "stale" });
    expect(loadDraft()?.draft).toEqual(edited);
    expect(storage.setItem).toHaveBeenCalledTimes(2);
  });

  it("видаляє лише обрану ревізію і зберігає активну та інші чернетки", () => {
    stubStorage();
    for (let index = 1; index <= 3; index++) expect(open(draft, index)).toHaveProperty("state");
    const { drafts, current } = readDraftStorage();
    const [active, selected, other] = drafts;
    expect(deleteStoredDraft(selected, null)).toHaveProperty("state");
    expect(readDraftStorage().drafts).toEqual([active, other]);
    expect(loadDraft()).toEqual(current);
    expect(deleteStoredDraft(selected, null)).toEqual({ error: "stale" });
  });

  it("захищає активну, незавершену або змінену ревізію та збій запису", () => {
    const storage = stubStorage();
    saveDraft(draft, false);
    const old = loadDraft()!;
    expect(deleteStoredDraft(old, null)).toEqual({ error: "stale" });
    saveDraft({ ...draft, text: "Інша ревізія" }, true);
    const pending = loadDraft()!;
    expect(deleteStoredDraft(old, old)).toEqual({ error: "stale" });
    expect(deleteStoredDraft(pending, pending)).toEqual({ error: "stale" });
    saveDraft(draft, false);
    const editable = loadDraft()!;
    const before = storage.raw();
    storage.setItem.mockImplementationOnce(() => { throw new Error("storage full"); });
    expect(deleteStoredDraft(editable, editable)).toEqual({ error: "storage" });
    expect(storage.raw()).toBe(before);
    expect(deleteStoredDraft(editable, editable)).toHaveProperty("state");
    expect(loadDraft()).toBeNull();
  });

  it("успішна публікація видаляє лише свою копію й ревізію", () => {
    stubStorage();
    expect(open(draft, 1)).toHaveProperty("state");
    expect(open({ ...draft, text: "Копія здалеку" }, 2)).toHaveProperty("state");
    const stale = loadDraft()!;
    expect(saveDraft(stale.draft, true, { attemptId: "attempt" })).toBe(true);
    const submitted = loadDraft()!;
    expect(clearDraft(stale)).toBe(false);
    expect(clearDraft(submitted)).toBe(true);
    expect(loadDraft()).toBeNull();
    expect(readDraftStorage().drafts).toMatchObject([{ draft, sourceId: "rdl_0000000000000001", pending: false }]);
  });
});
