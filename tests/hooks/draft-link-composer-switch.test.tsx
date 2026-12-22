import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { draft, openIncoming, requestField, SOURCE_ID, TestRequestComposer as RequestComposer } from "../helpers/draft-link-composer";
import { authFlowStore, sessionStore } from "@/lib/auth/client";
import { draftLinkStore } from "@/lib/requests/draft-link-client";
import { clearDraft, DRAFT_STORAGE_KEY, loadDraft, readDraftStorage, saveDraft } from "@/lib/requests/draft";

const secondSource = "rdl_0000000000000002";
const initial = { ...draft, text: "Мій власний текст", budget: 2400 };

const openList = async (count: number) => {
  fireEvent.click(await screen.findByRole("button", { name: `Чернетки · ${count}` }));
  return screen.findByRole("list", { name: "Збережені чернетки" });
};

describe("бібліотека чернеток", () => {
  it("мігрує незмінену стару чернетку без дублювання", async () => {
    window.localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify({ draft, imported: true, pending: false }));
    render(<RequestComposer />);
    await openIncoming(draft);
    expect(draftLinkStore.get().kind).toBe("applied");
    expect(readDraftStorage().drafts).toHaveLength(1);
    expect(loadDraft()).toMatchObject({ sourceId: SOURCE_ID, pending: false });
    expect(screen.getByRole("button", { name: "Чернетки · 1" })).toBeTruthy();
  });

  it("звичайний ввід та умови самі зберігаються й відновлюються після reload", async () => {
    const view = render(<RequestComposer />);
    await act(async () => {});
    fireEvent.focus(requestField());
    fireEvent.change(requestField(), { target: { value: initial.text } });
    expect(await screen.findByRole("button", { name: "Увійти й опублікувати запит" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Бюджет/ }));
    await waitFor(() => expect(loadDraft()?.draft).toMatchObject({ text: initial.text, budget: 1200, channelOptIn: true }));
    expect(loadDraft()?.pending).toBe(false);
    expect(authFlowStore.get()).toBeNull();
    view.unmount();
    render(<RequestComposer />);
    await waitFor(() => expect(requestField().value).toBe(initial.text));
    expect(screen.getByRole("button", { name: "Бюджет 1200" })).toBeTruthy();
  });

  it.each([
    { tags: [{ id: "web-analytics", label: "Веб-аналітика" }] },
    { budget: 1200 },
    { deadlineDate: "2099-12-01" },
    { deadline: "week" },
    { cityId: "lviv" },
    { channelOptIn: true },
  ] as const)("зберігає однаковий текст з іншими умовами %o окремо", async (changes) => {
    const saved = { ...draft, ...changes, tags: [...(("tags" in changes && changes.tags) || draft.tags)] };
    saveDraft(saved, false);
    render(<RequestComposer />);
    await openIncoming(draft);
    expect(readDraftStorage().drafts.map(({ draft }) => draft)).toEqual([draft, saved]);
    expect(screen.getByRole("button", { name: "Чернетки · 2" })).toBeTruthy();
  });

  it("відрізняє явно вибране «Віддалено» від невказаного міста", async () => {
    const remote = { ...draft, cityId: null };
    saveDraft(remote, false, { remote: true });
    render(<RequestComposer />);
    await openIncoming(remote);
    expect(readDraftStorage().drafts).toHaveLength(2);
    expect(readDraftStorage().drafts[1].remote).toBe(true);
    expect(loadDraft()?.remote).toBeUndefined();
  });

  it("відкриває третю чернетку одразу, повторює змінену версію та повертає список після reload", async () => {
    sessionStore.set({ status: "user", user: { id: "u1", email: "test@example.com", name: null, via: "email" } });
    saveDraft(initial, false);
    const view = render(<RequestComposer />);
    await openIncoming(draft);
    expect(requestField().value).toBe(draft.text);
    expect(screen.getByRole("button", { name: "Опублікувати запит" }).tabIndex).toBe(0);
    const edited = "Мої правки до першого посилання";
    fireEvent.change(requestField(), { target: { value: edited } });
    const third = { ...draft, text: "Третя чернетка" };
    await openIncoming(third, secondSource);
    expect(requestField().value).toBe(third.text);
    expect(loadDraft()?.pending).toBe(false);
    expect(authFlowStore.get()).toBeNull();
    await openIncoming(draft);
    expect(requestField().value).toBe(edited);
    expect(readDraftStorage().drafts).toHaveLength(3);
    view.unmount();
    draftLinkStore.set({ kind: "idle" });
    render(<RequestComposer />);
    const list = await openList(3);
    const cards = within(list).getAllByRole("button");
    expect(cards[0].textContent).toContain(edited);
    expect(cards[0].getAttribute("aria-current")).toBe("true");
    fireEvent.click(within(list).getByRole("button", { name: new RegExp(`^(?!Видалити).*${initial.text}`) }));
    await waitFor(() => expect(requestField().value).toBe(initial.text));
    expect(loadDraft()?.draft.budget).toBe(2400);
    expect(screen.queryByRole("list", { name: "Збережені чернетки" })).toBeNull();
    const reopened = await openList(3);
    expect(within(reopened).getAllByRole("button")[0].textContent).toContain(initial.text);
  });

  it("дозволяє відкрити єдину збережену чернетку після публікації поточної", async () => {
    saveDraft(initial, false);
    const view = render(<RequestComposer />);
    await openIncoming(draft);
    view.unmount();
    expect(clearDraft(loadDraft()!)).toBe(true);
    expect(loadDraft()).toBeNull();
    render(<RequestComposer />);
    const list = await openList(1);
    fireEvent.click(within(list).getByRole("button", { name: new RegExp(`^(?!Видалити).*${initial.text}`) }));
    expect(requestField().value).toBe(initial.text);
    expect(screen.getByRole("button", { name: "Чернетки · 1" })).toBeTruthy();
  });

  it("скасовує видалення або прибирає лише обрану чернетку, не змінюючи текст редактора", async () => {
    saveDraft(initial, false);
    render(<RequestComposer />);
    await openIncoming(draft);
    const list = await openList(2);
    const remove = () => fireEvent.click(within(list).getByRole("button", { name: `Видалити чернетку: ${initial.text}` }));
    remove();
    expect(screen.getByRole("button", { name: "Скасувати" })).toBe(document.activeElement);
    fireEvent.click(screen.getByRole("button", { name: "Скасувати" }));
    expect(readDraftStorage().drafts).toHaveLength(2);
    remove();
    fireEvent.click(screen.getByRole("button", { name: "Видалити назавжди" }));
    expect(screen.getByText("Чернетку видалено.")).toBeTruthy();
    expect(readDraftStorage().drafts.map(({ draft }) => draft.text)).toEqual([draft.text]);
    expect(requestField().value).toBe(draft.text);
    expect(screen.queryByRole("button", { name: `Видалити чернетку: ${initial.text}` })).toBeNull();
  });

  it("видаляє останню синхронізовану чернетку та не відновлює її автозбереженням", async () => {
    saveDraft(initial, false);
    const view = render(<RequestComposer />);
    await waitFor(() => expect(requestField().value).toBe(initial.text));
    const list = await openList(1);
    fireEvent.click(within(list).getByRole("button", { name: `Видалити чернетку: ${initial.text}` }));
    fireEvent.click(screen.getByRole("button", { name: "Видалити назавжди" }));
    expect(requestField().value).toBe("");
    expect(screen.getByText("Збережених чернеток немає.")).toBeTruthy();
    expect(loadDraft()).toBeNull();
    expect(readDraftStorage().drafts).toEqual([]);
    view.unmount();
    render(<RequestComposer />);
    await act(async () => {});
    expect(requestField().value).toBe("");
  });

  it("не видаляє чернетку, якщо її ревізія змінилася після підтвердження вибору", async () => {
    saveDraft(initial, false);
    render(<RequestComposer />);
    await waitFor(() => expect(requestField().value).toBe(initial.text));
    const list = await openList(1);
    fireEvent.click(within(list).getByRole("button", { name: `Видалити чернетку: ${initial.text}` }));
    const remote = { ...initial, text: "Нова ревізія в іншій вкладці" };
    saveDraft(remote, false);
    fireEvent.click(screen.getByRole("button", { name: "Видалити назавжди" }));
    expect(screen.getByText(/Не вдалося видалити чернетку/)).toBeTruthy();
    expect(loadDraft()?.draft).toEqual(remote);
    expect(requestField().value).toBe(initial.text);
  });

  it("закриває стрічку чернеток, коли відкривається список групи на мапі", async () => {
    window.matchMedia = vi.fn().mockImplementation((media: string) => ({
      matches: media === "(min-width: 768px)" || media === "(prefers-reduced-motion: reduce)",
      addEventListener: vi.fn(), removeEventListener: vi.fn(),
    }));
    saveDraft(initial, false);
    render(<RequestComposer />);
    await openIncoming(draft);
    await openList(2);
    expect(screen.getByRole("region", { name: "Чернетки" })).toBeTruthy();
    const group = document.createElement("section");
    group.className = "group-preview glass-panel";
    group.setAttribute("role", "group");
    try {
      act(() => document.body.appendChild(group));
      await waitFor(() => expect(screen.queryByRole("region", { name: "Чернетки" })).toBeNull());
      expect(requestField().value).toBe(draft.text);
      expect(readDraftStorage().drafts).toHaveLength(2);
    } finally { group.remove(); }
  });

  it("звичайна нова чернетка не замінює збережену після публікації", async () => {
    saveDraft(initial, false);
    const view = render(<RequestComposer />);
    await openIncoming(draft);
    view.unmount();
    clearDraft(loadDraft()!);
    render(<RequestComposer />);
    await screen.findByRole("button", { name: "Чернетки · 1" });
    fireEvent.change(requestField(), { target: { value: "Наступний текст" } });
    await screen.findByRole("button", { name: "Чернетки · 2" });
    expect(readDraftStorage().drafts.map(({ draft }) => draft.text)).toEqual(["Наступний текст", initial.text]);
  });

  it("нічого не замінює, якщо браузер не може зберегти бібліотеку", async () => {
    saveDraft(initial, false);
    render(<RequestComposer />);
    await waitFor(() => expect(requestField().value).toBe(initial.text));
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new DOMException("Quota exceeded", "QuotaExceededError"); });
    await openIncoming(draft);
    expect(await screen.findByText(/Не вдалося зберегти чернетку/)).toBeTruthy();
    expect(requestField().value).toBe(initial.text);
    expect(readDraftStorage().drafts.map(({ draft }) => draft)).toEqual([initial]);
  });

  it("не підміняє пошкоджену копію у сховищі", async () => {
    const malformed = '{"draft":{"text":"Синтетичний запис"},"pending":false}';
    window.localStorage.setItem(DRAFT_STORAGE_KEY, malformed);
    render(<RequestComposer />);
    await openIncoming(draft);
    expect(await screen.findByText(/Не вдалося зберегти чернетку/)).toBeTruthy();
    expect(window.localStorage.getItem(DRAFT_STORAGE_KEY)).toBe(malformed);
    expect(requestField().value).toBe("");
  });

  it("не замінює поточну дію входу або публікації", async () => {
    authFlowStore.set({ mode: "publish", attemptId: "attempt-a" });
    render(<RequestComposer />);
    await openIncoming(draft);
    expect(await screen.findByText(/Завершіть поточну дію/)).toBeTruthy();
    expect(authFlowStore.get()).toEqual({ mode: "publish", attemptId: "attempt-a" });
    expect(loadDraft()).toBeNull();
  });

  it("не дозволяє замінити поточні файли", async () => {
    sessionStore.set({ status: "user", user: { id: "u1", email: "test@example.com", name: null, via: "email" } });
    render(<RequestComposer />);
    await openIncoming(draft);
    fireEvent.change(screen.getByLabelText("Додати файл"), { target: { files: [new File(["data"], "test.txt", { type: "text/plain" })] } });
    await openIncoming({ ...draft, text: "Інший запит" }, secondSource);
    expect(await screen.findByText(/спершу приберіть файли/)).toBeTruthy();
    expect(requestField().value).toBe(draft.text);
    expect(readDraftStorage().drafts).toHaveLength(1);
  });

  it("не відновлює минулий термін при повторному відкритті за посиланням", async () => {
    const expired = { ...draft, deadlineDate: "2000-01-01" };
    render(<RequestComposer />);
    await openIncoming(expired);
    expect(await screen.findByText(/Оберіть новий термін/)).toBeTruthy();
    expect(loadDraft()?.draft.deadlineDate).toBeNull();
    await openIncoming(expired);
    expect(draftLinkStore.get().kind).toBe("applied");
    expect(readDraftStorage().drafts).toHaveLength(1);
  });

  it("оновлює список з іншої вкладки і зберігає локальні правки окремим чернетком", async () => {
    saveDraft(initial, false);
    render(<RequestComposer />);
    await waitFor(() => expect(requestField().value).toBe(initial.text));
    const remote = { ...initial, text: "Правки в іншій вкладці" };
    saveDraft(remote, false);
    act(() => window.dispatchEvent(new StorageEvent("storage", { key: DRAFT_STORAGE_KEY })));
    expect(requestField().value).toBe(initial.text);
    expect(await screen.findByRole("button", { name: "Чернетки · 1" })).toBeTruthy();
    const local = "Мої незбережені правки";
    fireEvent.change(requestField(), { target: { value: local } });
    expect(loadDraft()?.draft.text).toBe(remote.text);
    fireEvent.click(await screen.findByRole("button", { name: "Зберегти мої правки" }));
    await waitFor(() => expect(loadDraft()?.draft.text).toBe(local));
    expect(readDraftStorage().drafts.map(({ draft }) => draft.text)).toEqual([local, remote.text]);
    expect(requestField().value).toBe(local);
  });

  it("дописує відновлену з порожнього поля чернетку в ту саму копію", async () => {
    render(<RequestComposer />);
    await act(async () => {});
    expect(saveDraft(initial, false)).toBe(true);
    act(() => window.dispatchEvent(new StorageEvent("storage", { key: DRAFT_STORAGE_KEY })));
    fireEvent.change(requestField(), { target: { value: "Локальний опис" } });
    fireEvent.click(await screen.findByRole("button", { name: "Зберегти мої правки" }));
    await waitFor(() => expect(loadDraft()?.draft.text).toBe("Локальний опис"));
    const id = loadDraft()?.id;
    fireEvent.change(requestField(), { target: { value: "Продовження локального опису" } });
    await waitFor(() => expect(loadDraft()).toMatchObject({ id, draft: { text: "Продовження локального опису" } }));
    expect(readDraftStorage().drafts).toHaveLength(2);
  });
});
