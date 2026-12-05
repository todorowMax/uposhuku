import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { draft, openIncoming, replaceWithLinked, requestField, TestRequestComposer as RequestComposer, restorePrevious } from "../helpers/draft-link-composer";
import { authFlowStore, sessionStore } from "@/lib/auth/client";
import { draftLinkStore } from "@/lib/requests/draft-link-client";
import { clearDraft, loadDraft, readDraftStorage, saveDraft } from "@/lib/requests/draft";

describe("перемикання запитів за посиланням", () => {
  it("повторно відкриває ту саму заявку зі сховища без конфлікту", async () => {
    saveDraft(draft, false, { imported: true });
    render(<RequestComposer />);
    await act(async () => { draftLinkStore.set({ kind: "incoming", draft, touched: false }); });
    expect(draftLinkStore.get().kind).toBe("applied");
    expect((screen.getByLabelText("Що потрібно створити?") as HTMLTextAreaElement).value).toBe(draft.text);
    expect(loadDraft()?.pending).toBe(false);
  });
  it("повторно відкриває той самий незмінений запит у вже відкритій формі", async () => {
    render(<RequestComposer />);
    await act(async () => { draftLinkStore.set({ kind: "incoming", draft, touched: false }); });
    expect(draftLinkStore.get().kind).toBe("applied");
    await act(async () => { draftLinkStore.set({ kind: "incoming", draft, touched: false }); });
    expect(draftLinkStore.get().kind).toBe("applied");
    expect((screen.getByLabelText("Що потрібно створити?") as HTMLTextAreaElement).value).toBe(draft.text);
  });
  it("не змінює кнопку публікації звичайної форми", async () => {
    render(<RequestComposer />);
    fireEvent.focus(requestField());
    expect(await screen.findByRole("button", { name: "Знайти виконавців" })).toBeTruthy();
  });
  it.each([
    ["тегами", { tags: [{ id: "web-analytics", label: "Веб-аналітика" }] }],
    ["бюджетом", { budget: 1200 }],
    ["датою", { deadlineDate: "2099-12-01" }],
    ["терміном", { deadline: "week" }],
    ["містом", { cityId: "lviv" }],
    ["дозволом Telegram", { channelOptIn: true }],
  ] as const)("однаковий текст з іншими %s захищено", async (_label, edited) => {
    const saved = { ...draft, ...edited, tags: [...("tags" in edited ? edited.tags : draft.tags)] };
    saveDraft(saved, false, { imported: true });
    render(<RequestComposer />);
    await openIncoming(draft);
    expect(await screen.findByRole("button", { name: replaceWithLinked })).toBeTruthy();
    expect(requestField().value).toBe(draft.text);
    expect(loadDraft()?.draft).toEqual(saved);
    fireEvent.click(screen.getByRole("button", { name: "Залишити мій запит" }));
    expect(loadDraft()?.draft).toEqual(saved);
    expect(screen.queryByRole("button", { name: replaceWithLinked })).toBeNull();
  });
  it("відрізняє явно вибране «Віддалено» від невказаного міста", async () => {
    const remote = { ...draft, cityId: null };
    saveDraft(remote, false, { imported: true, remote: true });
    render(<RequestComposer />);
    await openIncoming(remote);
    expect(await screen.findByRole("button", { name: replaceWithLinked })).toBeTruthy();
    expect(loadDraft()?.remote).toBe(true);
  });
  it("розкладає попередження, поле та дії при першому відкритті іншого запиту після входу", async () => {
    sessionStore.set({ status: "user", user: { id: "u1", email: "test@example.com", name: null, via: "email" } });
    const initial = { ...draft, text: "Мій власний текст" };
    saveDraft(initial, false);
    render(<RequestComposer />);

    await openIncoming(draft);

    expect(await screen.findByRole("button", { name: replaceWithLinked })).toBeTruthy();
    expect(requestField().value).toBe(initial.text);
    expect(loadDraft()?.draft).toEqual(initial);
    expect(screen.getByLabelText("Додати файл")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Знайти виконавців" }).tabIndex).toBe(0);
    expect(requestField().closest("form")?.dataset).toMatchObject({
      expanded: "true", wide: "true", actionsVisible: "true", tray: "true",
    });
  });
  it("відкриває інший запит лише після явної дії та відновлює попередній після перезавантаження", async () => {
    const initial = { ...draft, text: "Мій власний текст", budget: 2400 };
    saveDraft(initial, false);
    const view = render(<RequestComposer />);
    await openIncoming(draft);
    expect(requestField().value).toBe(initial.text);
    fireEvent.click(await screen.findByRole("button", { name: replaceWithLinked }));
    await waitFor(() => expect(requestField().value).toBe(draft.text));
    expect(document.activeElement).toBe(requestField());
    expect(loadDraft()?.pending).toBe(false);
    expect(authFlowStore.get()).toBeNull();
    fireEvent.change(requestField(), { target: { value: "Змінений запит із посилання" } });
    await waitFor(() => expect(loadDraft()?.draft.text).toBe("Змінений запит із посилання"));
    view.unmount();
    draftLinkStore.set({ kind: "idle" });
    render(<RequestComposer />);
    expect(await screen.findByRole("button", { name: restorePrevious })).toBeTruthy();
    expect(requestField().value).toBe("Змінений запит із посилання");
    fireEvent.click(screen.getByRole("button", { name: restorePrevious }));
    await waitFor(() => expect(requestField().value).toBe(initial.text));
    expect(loadDraft()?.draft.budget).toBe(2400);
    fireEvent.click(screen.getByRole("button", { name: restorePrevious }));
    await waitFor(() => expect(requestField().value).toBe("Змінений запит із посилання"));
  });
  it("зберігає попередній запит, коли опублікований прибрано зі сховища", async () => {
    const initial = { ...draft, text: "Мій власний текст" };
    saveDraft(initial, false);
    const view = render(<RequestComposer />);
    await openIncoming(draft);
    fireEvent.click(await screen.findByRole("button", { name: replaceWithLinked }));
    await waitFor(() => expect(loadDraft()?.draft.text).toBe(draft.text));
    view.unmount();
    clearDraft();
    expect(loadDraft()).toBeNull();
    render(<RequestComposer />);
    fireEvent.click(await screen.findByRole("button", { name: restorePrevious }));
    expect(requestField().value).toBe(initial.text);
    expect(screen.queryByRole("button", { name: restorePrevious })).toBeNull();
  });
  it("не замінює жодну з двох збережених копій третьою", async () => {
    const initial = { ...draft, text: "Мій власний текст" };
    saveDraft(initial, false);
    render(<RequestComposer />);
    await openIncoming(draft);
    fireEvent.click(await screen.findByRole("button", { name: replaceWithLinked }));
    await waitFor(() => expect(loadDraft()?.draft.text).toBe(draft.text));
    await openIncoming({ ...draft, text: "Ще один запит із посилання" });
    expect(await screen.findByText(/два незавершені запити/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: replaceWithLinked })).toBeNull();
    expect(requestField().value).toBe(draft.text);
    expect(readDraftStorage()).toMatchObject({ kind: "ready", previous: { draft: initial } });
    expect(requestField().closest("form")?.dataset.tray).toBe("true");
  });
  it("нічого не замінює, якщо браузер не може зберегти обидва запити", async () => {
    const initial = { ...draft, text: "Мій власний текст" };
    saveDraft(initial, false);
    render(<RequestComposer />);
    await openIncoming(draft);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new DOMException("Quota exceeded", "QuotaExceededError"); });
    fireEvent.click(await screen.findByRole("button", { name: replaceWithLinked }));
    expect((await screen.findByRole("alert")).textContent).toContain("Не вдалося зберегти обидва запити");
    expect(requestField().value).toBe(initial.text);
    expect(loadDraft()?.draft).toEqual(initial);
    expect(readDraftStorage()).toMatchObject({ kind: "ready", previous: null });
  });
  it("дає прочитати запит при першому відкритті, навіть якщо браузер його не зберігає", async () => {
    render(<RequestComposer />);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("Unavailable"); });
    await openIncoming(draft);
    expect(requestField().value).toBe(draft.text);
    expect(await screen.findByText(/Браузер не зберігає запит/)).toBeTruthy();
    fireEvent.submit(requestField().closest("form")!);
    expect(authFlowStore.get()).toBeNull();
  });
  it("не замінює пошкоджену копію у сховищі", async () => {
    const malformed = '{"draft":{"text":"Синтетичний запис"},"pending":false}';
    window.localStorage.setItem("vm:request-draft", malformed);
    render(<RequestComposer />);
    await openIncoming(draft);
    expect(await screen.findByText(/Не вдалося прочитати збережений запит/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: replaceWithLinked })).toBeNull();
    expect(window.localStorage.getItem("vm:request-draft")).toBe(malformed);
    expect(requestField().closest("form")?.dataset.tray).toBe("true");
  });
  it("не замінює поточну дію входу або публікації", async () => {
    authFlowStore.set({ mode: "publish" });
    render(<RequestComposer />);
    await openIncoming(draft);
    expect(await screen.findByText(/Завершіть поточну дію/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: replaceWithLinked })).toBeNull();
    expect(authFlowStore.get()).toEqual({ mode: "publish" });
    expect(loadDraft()).toBeNull();
    expect(requestField().closest("form")?.dataset.tray).toBe("true");
  });
  it("не дозволяє замінити поточні файли", async () => {
    sessionStore.set({ status: "user", user: { id: "u1", email: "test@example.com", name: null, via: "email" } });
    render(<RequestComposer />);
    await openIncoming(draft);
    fireEvent.change(screen.getByLabelText("Додати файл"), { target: { files: [new File(["data"], "test.txt", { type: "text/plain" })] } });
    await openIncoming({ ...draft, text: "Інший запит" });
    expect(await screen.findByText(/Запит із файлами не можна замінити/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: replaceWithLinked })).toBeNull();
    expect(requestField().value).toBe(draft.text);
    expect(requestField().closest("form")?.dataset.tray).toBe("true");
  });
  it("не показує конфлікт при повторному відкритті запиту з минулим терміном", async () => {
    const expired = { ...draft, deadlineDate: "2000-01-01" };
    render(<RequestComposer />);
    await openIncoming(expired);
    expect(await screen.findByText(/Оберіть новий термін/)).toBeTruthy();
    expect(loadDraft()?.draft.deadlineDate).toBeNull();
    await openIncoming(expired);
    expect(draftLinkStore.get().kind).toBe("applied");
    expect(screen.queryByRole("button", { name: replaceWithLinked })).toBeNull();
  });
});
