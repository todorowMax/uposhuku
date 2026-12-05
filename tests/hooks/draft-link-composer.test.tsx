import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RequestComposer } from "@/components/composer/request-composer";
import { authFlowStore, sessionStore, composingStore } from "@/lib/auth/client";
import { draftLinkStore } from "@/lib/requests/draft-link-client";
import { draftAttemptStore, finishDraftAttempt } from "@/lib/requests/draft-lifecycle";
import { loadDraft, saveDraft } from "@/lib/requests/draft";

vi.mock("@/components/composer/attachments", () => ({ Attachments: () => null }));
vi.mock("@/components/composer/file-picker-button", () => ({
  FilePickerButton: ({ onPick }: { onPick: (event: React.ChangeEvent<HTMLInputElement>) => void }) =>
    <input aria-label="Додати файл" type="file" onChange={onPick} />,
}));
vi.mock("@/lib/requests/files-client", () => ({
  uploadRequestFile: () => new Promise(() => {}),
  discardRequestFile: vi.fn(),
}));
vi.mock("@/components/composer/request-tag-row", () => ({ RequestTagRow: () => null }));
vi.mock("@/components/composer/specialist-filters", () => ({ SpecialistFilters: () => null }));
vi.mock("@/components/first-steps/lazy-first-steps", () => ({ FirstSteps: () => null }));
vi.mock("@/components/map/use-first-steps-availability", () => ({ useFirstStepsAvailability: () => false }));
vi.mock("@/components/auth/auth-panel", () => ({ AuthPanel: () => null }));
vi.mock("@/components/requests/request-dock", () => ({ RequestDock: () => null }));
vi.mock("@/components/requests/restore-notice", () => ({ RestoreNotice: () => null }));
vi.mock("@/lib/requests/side-panel", () => ({ useSidePanelOpen: () => false, useSidePanelWide: () => false }));
vi.mock("@/components/composer/request-params", () => ({
  EMPTY_PARAMS: { budget: null, deadline: null, deadlineDate: null, cityId: null, remote: false, channel: true },
  RequestParams: ({ value, onChange }: { value: { budget: number | null }; onChange: (value: object) => void }) =>
    <button type="button" onClick={() => onChange({ ...value, budget: 1200 })}>Бюджет {value.budget}</button>,
}));

const draft = { text: "Манікюр у Києві", tags: [{ id: "beauty", label: "Краса" }], files: [], budget: null, deadline: null, deadlineDate: null, cityId: "kyiv", channelOptIn: false };
beforeEach(() => {
  window.localStorage.clear();
  window.history.replaceState(null, "", "/draft-request?auth=google");
  authFlowStore.set(null);
  sessionStore.set({ status: "guest" });
  composingStore.set(false);
  draftLinkStore.set({ kind: "idle" });
  draftAttemptStore.set(null);
  window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("імпорт у поле запиту", () => {
  it("заповнює поле без входу або публікації й зберігає pending=false", async () => {
    render(<RequestComposer />);
    act(() => draftLinkStore.set({ kind: "incoming", draft, touched: false }));
    await waitFor(() => expect((screen.getByLabelText("Що потрібно створити?") as HTMLTextAreaElement).value).toBe(draft.text));
    expect(authFlowStore.get()).toBeNull();
    expect(composingStore.get()).toBe(true);
    expect(loadDraft()?.pending).toBe(false);
    expect(loadDraft()?.draft.channelOptIn).toBe(false);
  });
  it("порожній імпорт згортається надовго і зберігає умови після повторного відкриття", async () => {
    render(<RequestComposer />);
    act(() => draftLinkStore.set({ kind: "incoming", draft, touched: false }));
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
    act(() => draftLinkStore.set({ kind: "incoming", draft, touched: false }));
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
    act(() => draftLinkStore.set({ kind: "incoming", draft, touched: false }));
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
    act(() => draftLinkStore.set({ kind: "incoming", draft, touched: false }));
    const field = screen.getByLabelText("Що потрібно створити?") as HTMLTextAreaElement;
    await waitFor(() => expect(field.value).toBe(draft.text));
    fireEvent.change(field, { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Закрити профіль" }), { detail: 0 });
    expect(closeProfile).toHaveBeenCalledOnce();
    expect(field.closest("form")!.dataset.phase).toBe("closing");
  });
  it("нове повідомлення про помилку розкриває закрите поле", async () => {
    render(<RequestComposer />);
    act(() => draftLinkStore.set({ kind: "incoming", draft, touched: false }));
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
    expect(screen.getByText(/Не вдалося відкрити посилання/)).toBeTruthy();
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
      act(() => draftLinkStore.set({ kind: "incoming", draft, touched: false }));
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
    await act(async () => { draftLinkStore.set({ kind: "incoming", draft, touched: false }); });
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
    act(() => draftLinkStore.set({ kind: "incoming", draft, touched: false }));
    const field = screen.getByLabelText("Що потрібно створити?") as HTMLTextAreaElement;
    await waitFor(() => expect(field.value).toBe(draft.text));
    fireEvent.click(document.body);
    expect(field.closest("form")!.dataset.phase).toBe("open");
    expect(field.value).toBe(draft.text);
  });
  it("порожній текст із файлом не згортає форму", async () => {
    sessionStore.set({ status: "user", user: { id: "u1", email: "test@example.com", name: null, via: "email" } });
    render(<RequestComposer />);
    act(() => draftLinkStore.set({ kind: "incoming", draft, touched: false }));
    const field = screen.getByLabelText("Що потрібно створити?") as HTMLTextAreaElement;
    await waitFor(() => expect(field.value).toBe(draft.text));
    fireEvent.change(screen.getByLabelText("Додати файл"), { target: { files: [new File(["data"], "test.txt", { type: "text/plain" })] } });
    fireEvent.change(field, { target: { value: "" } });
    fireEvent.click(document.body);
    expect(field.closest("form")!.dataset.phase).toBe("open");
  });
  it("не замінює введений текст після пізньої відповіді", async () => {
    render(<RequestComposer />);
    fireEvent.change(screen.getByLabelText("Що потрібно створити?"), { target: { value: "Мій власний текст" } });
    act(() => draftLinkStore.set({ kind: "incoming", draft, touched: true }));
    expect((screen.getByLabelText("Що потрібно створити?") as HTMLTextAreaElement).value).toBe("Мій власний текст");
    expect(await screen.findByText(/У вас уже є чернетка/)).toBeTruthy();
    expect(loadDraft()).toBeNull();
  });
  it("відновлює локальну чернетку після звичайного входу без публікації", async () => {
    saveDraft(draft, false);
    window.history.replaceState(null, "", "/?auth=google");
    render(<RequestComposer />);
    await waitFor(() => expect((screen.getByLabelText("Що потрібно створити?") as HTMLTextAreaElement).value).toBe(draft.text));
    expect(authFlowStore.get()).toBeNull();
    expect(loadDraft()?.pending).toBe(false);
  });
  it("не перезаписує умови, вибрані без тексту", async () => {
    render(<RequestComposer />);
    fireEvent.focus(screen.getByLabelText("Що потрібно створити?"));
    const budget = await screen.findByRole("button", { name: /Бюджет/ });
    fireEvent.click(budget);
    act(() => draftLinkStore.set({ kind: "incoming", draft, touched: false }));
    expect(await screen.findByText(/У вас уже є чернетка/)).toBeTruthy();
    expect(screen.getByRole("button", { name: /Бюджет 1200/ })).toBeTruthy();
  });
  it("скасування власної спроби зберігає правки з pending=false", async () => {
    render(<RequestComposer />);
    act(() => draftLinkStore.set({ kind: "incoming", draft, touched: false }));
    await waitFor(() => expect(loadDraft()?.imported).toBe(true));
    fireEvent.submit(screen.getByLabelText("Що потрібно створити?").closest("form")!);
    const id = loadDraft()?.attemptId;
    expect(id).toBeTruthy();
    expect(loadDraft()?.pending).toBe(true);
    act(() => { finishDraftAttempt("cancelled", id!); authFlowStore.set(null); });
    await waitFor(() => expect(loadDraft()?.pending).toBe(false));
    fireEvent.change(screen.getByLabelText("Що потрібно створити?"), { target: { value: "Змінений текст" } });
    await waitFor(() => expect(loadDraft()?.draft.text).toBe("Змінений текст"));
  });
  it("після OAuth не втрачає pending під час очікування, а після відмови відновлює текст", async () => {
    saveDraft(draft, true, { imported: true, attemptId: "attempt-a" });
    window.history.replaceState(null, "", "/?auth=google");
    render(<RequestComposer />);
    await waitFor(() => expect(authFlowStore.get()).toEqual({ mode: "publish" }));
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
    saveDraft({ ...draft, text: "Інша задача" }, true);
    render(<RequestComposer />);
    act(() => draftLinkStore.set({ kind: "incoming", draft, touched: false }));
    expect(await screen.findByText(/У вас уже є чернетка/)).toBeTruthy();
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
