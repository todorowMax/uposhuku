import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { draft, openIncoming, SOURCE_ID, TestRequestComposer as RequestComposer } from "../helpers/draft-link-composer";
import { authFlowStore, sessionStore, composingStore } from "@/lib/auth/client";
import { draftLinkStore } from "@/lib/requests/draft-link-client";
import { draftAttemptStore, finishDraftAttempt, rememberGooglePublish } from "@/lib/requests/draft-lifecycle";
import { isConfirmedDraft, loadDraft, readDraftStorage, saveDraft, writeDraft } from "@/lib/requests/draft";

describe("імпорт у поле запиту", () => {
  it("заповнює поле без входу або публікації й зберігає pending=false", async () => {
    render(<RequestComposer />);
    act(() => draftLinkStore.set({ kind: "incoming", draft, sourceId: SOURCE_ID }));
    await waitFor(() => expect((screen.getByLabelText("Що потрібно створити?") as HTMLTextAreaElement).value).toBe(draft.text));
    expect(authFlowStore.get()).toBeNull();
    expect(composingStore.get()).toBe(true);
    expect(loadDraft()?.pending).toBe(false);
    expect(loadDraft()?.draft.channelOptIn).toBe(false);
    expect(await screen.findByText("Перевірте опис і опублікуйте запит.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Увійти й опублікувати запит" })).toBeTruthy();
  });
  it("порожній імпорт згортається надовго і зберігає умови після повторного відкриття", async () => {
    render(<RequestComposer />);
    act(() => draftLinkStore.set({ kind: "incoming", draft, sourceId: SOURCE_ID }));
    const field = screen.getByLabelText("Що потрібно створити?") as HTMLTextAreaElement;
    await waitFor(() => expect(field.value).toBe(draft.text));
    vi.useFakeTimers();
    fireEvent.change(field, { target: { value: "" } });
    fireEvent.click(document.body);
    const form = field.closest("form")!;
    expect(form.dataset.phase).toBe("closing");
    await act(async () => { vi.advanceTimersByTime(300); });
    await act(async () => { vi.advanceTimersByTime(380); });
    expect(form.dataset.phase).toBe("closed");
    expect(loadDraft()?.draft.cityId).toBe("kyiv");
    expect(loadDraft()?.pending).toBe(false);
    fireEvent.focus(field);
    await act(async () => { vi.advanceTimersByTime(240); });
    await act(async () => { vi.advanceTimersByTime(680); });
    expect(form.dataset.phase).toBe("open");
    fireEvent.click(document.body);
    await act(async () => { vi.advanceTimersByTime(300); });
    await act(async () => { vi.advanceTimersByTime(380); });
    expect(form.dataset.phase).toBe("closed");
    expect(loadDraft()?.draft.cityId).toBe("kyiv");
    expect(loadDraft()?.pending).toBe(false);
  });
  it("зовнішня кнопка виконує click до початку згортання порожнього поля", async () => {
    const phasesAtClick: (string | undefined)[] = [];
    const closeProfile = vi.fn(() => phasesAtClick.push(document.querySelector("#request")?.closest("form")?.dataset.phase));
    render(<><RequestComposer /><button type="button" onClick={closeProfile}>Закрити профіль</button></>);
    act(() => draftLinkStore.set({ kind: "incoming", draft, sourceId: SOURCE_ID }));
    const field = screen.getByLabelText("Що потрібно створити?") as HTMLTextAreaElement;
    await waitFor(() => expect(field.value).toBe(draft.text));
    vi.useFakeTimers();
    fireEvent.change(field, { target: { value: "" } });
    const button = screen.getByRole("button", { name: "Закрити профіль" });
    fireEvent.pointerDown(button);
    expect(field.closest("form")!.dataset.phase).toBe("open");
    expect(closeProfile).not.toHaveBeenCalled();
    fireEvent.pointerUp(button);
    fireEvent.click(button);
    expect(closeProfile).toHaveBeenCalledOnce();
    expect(phasesAtClick).toEqual(["open"]);
    expect(field.closest("form")!.dataset.phase).toBe("closing");
    await act(async () => { vi.advanceTimersByTime(300); });
    await act(async () => { vi.advanceTimersByTime(380); });
    expect(field.closest("form")!.dataset.phase).toBe("closed");
  });
  it("click всередині поля та порталу не закриває порожню форму", async () => {
    render(<RequestComposer />);
    act(() => draftLinkStore.set({ kind: "incoming", draft, sourceId: SOURCE_ID }));
    const field = screen.getByLabelText("Що потрібно створити?") as HTMLTextAreaElement;
    await waitFor(() => expect(field.value).toBe(draft.text));
    fireEvent.change(field, { target: { value: "" } });
    const form = field.closest("form")!;
    fireEvent.click(field);
    expect(form.dataset.phase).toBe("open");
    const portal = document.createElement("div");
    portal.dataset.slot = "popover-content";
    document.body.appendChild(portal);
    try {
      fireEvent.click(portal);
      expect(form.dataset.phase).toBe("open");
    } finally { portal.remove(); }
  });
  it("клавіатурний click зовні згортає порожню форму", async () => {
    const closeProfile = vi.fn();
    render(<><RequestComposer /><button type="button" onClick={closeProfile}>Закрити профіль</button></>);
    act(() => draftLinkStore.set({ kind: "incoming", draft, sourceId: SOURCE_ID }));
    const field = screen.getByLabelText("Що потрібно створити?") as HTMLTextAreaElement;
    await waitFor(() => expect(field.value).toBe(draft.text));
    fireEvent.change(field, { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Закрити профіль" }), { detail: 0 });
    expect(closeProfile).toHaveBeenCalledOnce();
    expect(field.closest("form")!.dataset.phase).toBe("closing");
  });
  it("нове повідомлення про помилку розкриває закрите поле", async () => {
    render(<RequestComposer />);
    act(() => draftLinkStore.set({ kind: "incoming", draft, sourceId: SOURCE_ID }));
    const field = screen.getByLabelText("Що потрібно створити?") as HTMLTextAreaElement;
    await waitFor(() => expect(field.value).toBe(draft.text));
    vi.useFakeTimers();
    fireEvent.change(field, { target: { value: "" } });
    fireEvent.click(document.body);
    await act(async () => { vi.advanceTimersByTime(300); });
    await act(async () => { vi.advanceTimersByTime(380); });
    expect(field.closest("form")!.dataset.phase).toBe("closed");
    await act(async () => { draftLinkStore.set({ kind: "error", retryable: false }); });
    expect(field.closest("form")!.dataset.phase).toBe("open");
    vi.useRealTimers();
    expect(await screen.findByText(/Не вдалося відкрити посилання/)).toBeTruthy();
    expect(loadDraft()?.draft.cityId).toBe("kyiv");
  });
  it.each([
    { notice: { kind: "loading" } as const, elapsed: 0 },
    { notice: { kind: "loading" } as const, elapsed: 300 },
    { notice: { kind: "error", retryable: false } as const, elapsed: 0 },
    { notice: { kind: "error", retryable: false } as const, elapsed: 300 },
  ])(
    "нове повідомлення $notice.kind після $elapsed мс згортання лишається видимим",
    async ({ notice, elapsed }) => {
      render(<RequestComposer />);
      act(() => draftLinkStore.set({ kind: "incoming", draft, sourceId: SOURCE_ID }));
      const field = screen.getByLabelText("Що потрібно створити?") as HTMLTextAreaElement;
      await waitFor(() => expect(field.value).toBe(draft.text));
      vi.useFakeTimers();
      fireEvent.change(field, { target: { value: "" } });
      fireEvent.click(document.body);
      await act(async () => { vi.advanceTimersByTime(elapsed); });
      expect(field.closest("form")!.dataset.phase).toBe("closing");
      await act(async () => { draftLinkStore.set(notice); });
      expect(field.closest("form")!.dataset.phase).toBe("open");
      await act(async () => { vi.advanceTimersByTime(680); });
      expect(field.closest("form")!.dataset.phase).toBe("open");
      expect(loadDraft()?.draft.cityId).toBe("kyiv");
      expect(loadDraft()?.pending).toBe(false);
    },
  );
  it("імпорт під час згортання скасовує таймер закриття", async () => {
    render(<RequestComposer />);
    await act(async () => { draftLinkStore.set({ kind: "loading" }); });
    const field = screen.getByLabelText("Що потрібно створити?") as HTMLTextAreaElement;
    const form = field.closest("form")!;
    expect(form.dataset.phase).toBe("open");
    vi.useFakeTimers();
    fireEvent.click(document.body);
    expect(form.dataset.phase).toBe("closing");
    await act(async () => { draftLinkStore.set({ kind: "incoming", draft, sourceId: SOURCE_ID }); });
    expect(field.value).toBe(draft.text);
    expect(form.dataset.phase).toBe("open");
    await act(async () => { vi.advanceTimersByTime(300); });
    await act(async () => { vi.advanceTimersByTime(380); });
    expect(form.dataset.phase).toBe("open");
    expect(field.value).toBe(draft.text);
  });
  it("нова помилка того самого типу відкриває форму, стара не відкриває", async () => {
    render(<RequestComposer />);
    const error = { kind: "error", retryable: false } as const;
    await act(async () => { draftLinkStore.set(error); });
    const form = screen.getByLabelText("Що потрібно створити?").closest("form")!;
    expect(form.dataset.phase).toBe("open");
    vi.useFakeTimers();
    fireEvent.click(document.body);
    await act(async () => { vi.advanceTimersByTime(300); });
    await act(async () => { vi.advanceTimersByTime(380); });
    expect(form.dataset.phase).toBe("closed");
    await act(async () => { draftLinkStore.set(error); });
    expect(form.dataset.phase).toBe("closed");
    await act(async () => { draftLinkStore.set({ kind: "error", retryable: false }); });
    expect(form.dataset.phase).toBe("open");
  });
  it("текст не згортає форму при натисканні поза нею", async () => {
    render(<RequestComposer />);
    act(() => draftLinkStore.set({ kind: "incoming", draft, sourceId: SOURCE_ID }));
    const field = screen.getByLabelText("Що потрібно створити?") as HTMLTextAreaElement;
    await waitFor(() => expect(field.value).toBe(draft.text));
    fireEvent.click(document.body);
    expect(field.closest("form")!.dataset.phase).toBe("open");
    expect(field.value).toBe(draft.text);
  });
  it("порожній текст із файлом не згортає форму", async () => {
    sessionStore.set({ status: "user", user: { id: "u1", email: "test@example.com", name: null, via: "email" } });
    render(<RequestComposer />);
    act(() => draftLinkStore.set({ kind: "incoming", draft, sourceId: SOURCE_ID }));
    const field = screen.getByLabelText("Що потрібно створити?") as HTMLTextAreaElement;
    await waitFor(() => expect(field.value).toBe(draft.text));
    fireEvent.change(screen.getByLabelText("Додати файл"), { target: { files: [new File(["data"], "test.txt", { type: "text/plain" })] } });
    fireEvent.change(field, { target: { value: "" } });
    fireEvent.click(document.body);
    expect(field.closest("form")!.dataset.phase).toBe("open");
  });
  it("зберігає введений текст перед відкриттям пізньої відповіді", async () => {
    render(<RequestComposer />);
    await act(async () => {});
    fireEvent.change(screen.getByLabelText("Що потрібно створити?"), { target: { value: "Мій власний текст" } });
    await openIncoming(draft);
    expect((screen.getByLabelText("Що потрібно створити?") as HTMLTextAreaElement).value).toBe(draft.text);
    expect(await screen.findByRole("button", { name: "Чернетки · 2" })).toBeTruthy();
    expect(readDraftStorage().drafts.map(({ draft }) => draft.text)).toEqual([draft.text, "Мій власний текст"]);
  });
  it("відновлює локальну чернетку після звичайного входу без публікації", async () => {
    saveDraft(draft, false);
    window.history.replaceState(null, "", "/?auth=google");
    render(<RequestComposer />);
    await waitFor(() => expect((screen.getByLabelText("Що потрібно створити?") as HTMLTextAreaElement).value).toBe(draft.text));
    expect(authFlowStore.get()).toBeNull();
    expect(loadDraft()?.pending).toBe(false);
  });
  it("зберігає умови, вибрані без тексту, як окрему чернетку", async () => {
    render(<RequestComposer />);
    fireEvent.focus(screen.getByLabelText("Що потрібно створити?"));
    const budget = await screen.findByRole("button", { name: /Бюджет/ });
    fireEvent.click(budget);
    await openIncoming(draft);
    expect(readDraftStorage().drafts.map(({ draft }) => draft.budget)).toEqual([null, 1200]);
  });
  it("скасування власної спроби зберігає правки з pending=false", async () => {
    render(<RequestComposer />);
    act(() => draftLinkStore.set({ kind: "incoming", draft, sourceId: SOURCE_ID }));
    await waitFor(() => expect(loadDraft()?.imported).toBe(true));
    fireEvent.click(screen.getByRole("button", { name: "Увійти й опублікувати запит" }));
    const id = loadDraft()?.attemptId;
    expect(id).toBeTruthy();
    expect(loadDraft()?.pending).toBe(true);
    act(() => { finishDraftAttempt("cancelled", id!); authFlowStore.set(null); });
    await waitFor(() => expect(loadDraft()?.pending).toBe(false));
    fireEvent.change(screen.getByLabelText("Що потрібно створити?"), { target: { value: "Змінений текст" } });
    await waitFor(() => expect(loadDraft()?.draft.text).toBe("Змінений текст"));
  });
  it("після OAuth не втрачає pending під час очікування, а після відмови відновлює текст", async () => {
    writeDraft(draft, undefined, { pending: true, explicitPublish: true, meta: { imported: true, attemptId: "attempt-a" } });
    const saved = loadDraft();
    if (!isConfirmedDraft(saved)) throw new Error("Missing confirmed draft");
    expect(rememberGooglePublish(saved)).toBe(true);
    window.history.replaceState(null, "", "/?auth=google");
    render(<RequestComposer />);
    await waitFor(() => expect(authFlowStore.get()).toEqual({ mode: "publish", attemptId: "attempt-a" }));
    expect(loadDraft()?.pending).toBe(true);
    expect((screen.getByLabelText("Що потрібно створити?") as HTMLTextAreaElement).value).toBe("");
    act(() => { finishDraftAttempt("cancelled", "attempt-a"); authFlowStore.set(null); });
    await waitFor(() => expect((screen.getByLabelText("Що потрібно створити?") as HTMLTextAreaElement).value).toBe(draft.text));
    expect(loadDraft()?.pending).toBe(false);
  });
  it("старий результат не змінює нову спробу", () => {
    saveDraft(draft, true, { imported: true, attemptId: "new" });
    act(() => finishDraftAttempt("failed", "old"));
    expect(draftAttemptStore.get()).toBeNull();
    expect(loadDraft()?.pending).toBe(true);
  });
  it("не перезаписує збережений pending=true навіть без тексту у формі", async () => {
    writeDraft({ ...draft, text: "Інша задача" }, undefined, { pending: true, explicitPublish: true, meta: { attemptId: "attempt-a" } });
    render(<RequestComposer />);
    act(() => draftLinkStore.set({ kind: "incoming", draft, sourceId: SOURCE_ID }));
    expect(await screen.findByText(/Завершіть поточну дію/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Чернетки/ })).toBeNull();
    expect(loadDraft()?.draft.text).toBe("Інша задача");
    expect(loadDraft()?.pending).toBe(true);
    expect(authFlowStore.get()).toBeNull();
    vi.useFakeTimers();
    const form = screen.getByLabelText("Що потрібно створити?").closest("form")!;
    fireEvent.click(document.body);
    await act(async () => { vi.advanceTimersByTime(300); });
    await act(async () => { vi.advanceTimersByTime(380); });
    expect(form.dataset.phase).toBe("closed");
    expect(loadDraft()?.draft.text).toBe("Інша задача");
    expect(loadDraft()?.pending).toBe(true);
  });
});
