import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { writeConsent } from "@/kit/telemetry/client/consent";
import { RequestComposer } from "@/components/composer/request-composer";
import { draftLinkStore } from "@/lib/requests/draft-link-client";
import { draftPublicationStore, publishDraftAttempt, rememberGooglePublish } from "@/lib/requests/draft-lifecycle";
import { useAuthPanel } from "@/components/auth/use-auth-panel";
import { ApiError, authFlowStore, sessionStore } from "@/lib/auth/client";
import type * as AuthClient from "@/lib/auth/client";
import { draftAttemptStore } from "@/lib/requests/draft-lifecycle";
import { isConfirmedDraft, loadDraft, readDraftStorage, saveDraft, writeDraft } from "@/lib/requests/draft";
import { closeSpecialistList, specialistListStore } from "@/lib/map/specialist-list";

const mocks = vi.hoisted(() => ({ publish: vi.fn() }));
vi.mock("@/lib/auth/client", async (original) => ({ ...(await original<typeof AuthClient>()), publishRequest: mocks.publish }));
vi.mock("@/components/auth/use-turnstile", () => ({ useTurnstile: () => ({ pending: false, failed: false, boxRef: { current: null }, reset: vi.fn() }) }));
vi.mock("@/components/auth/use-terms-consent", () => ({ useTermsConsent: () => ({ agreed: true, confirm: () => true }) }));
vi.mock("@/lib/telemetry/track", () => ({ track: vi.fn(), EVENTS: { authStarted: "auth_started" } }));

vi.mock("@/components/composer/attachments", () => ({ Attachments: () => null }));
vi.mock("@/components/composer/file-picker-button", () => ({ FilePickerButton: () => null }));
vi.mock("@/components/composer/request-tag-row", () => ({ RequestTagRow: () => null }));
vi.mock("@/components/composer/specialist-filters", () => ({ SpecialistFilters: () => null }));
vi.mock("@/components/first-steps/lazy-first-steps", () => ({ FirstSteps: () => null }));
vi.mock("@/components/map/use-first-steps-availability", () => ({ useFirstStepsAvailability: () => false }));
vi.mock("@/components/auth/auth-panel", () => ({ AuthPanel: () => null }));
vi.mock("@/components/requests/request-dock", () => ({ RequestDock: () => null }));
vi.mock("@/components/requests/restore-notice", () => ({ RestoreNotice: () => null }));
vi.mock("@/lib/requests/side-panel", () => ({ useSidePanelOpen: () => false, useSidePanelWide: () => false }));

const draft = { text: "Манікюр у Києві", tags: [], files: [], budget: null, channelOptIn: false };
const user = { id: "u1", name: null, email: "test@example.com", via: "email" } as const;
const confirmedDraft = (attemptId: string, value = draft) => {
  writeDraft(value, undefined, { pending: true, explicitPublish: true, meta: { imported: true, attemptId } });
  const saved = loadDraft();
  if (!isConfirmedDraft(saved)) throw new Error("Missing confirmed draft");
  return saved;
};
beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  window.history.replaceState(null, "", "/");
  confirmedDraft("attempt-a");
  authFlowStore.set({ mode: "publish", attemptId: "attempt-a" });
  sessionStore.set({ status: "user", user });
  draftAttemptStore.set(null);
  draftPublicationStore.set(null);
  draftLinkStore.set({ kind: "idle" });
  mocks.publish.mockReset();
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  window.matchMedia = vi.fn().mockReturnValue({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); closeSpecialistList(); });

describe("завершення публікації чернетки", () => {
  it("ввід, Enter, Shift+Enter та завершення композиції не готують публікацію", async () => {
    window.localStorage.clear();
    window.history.replaceState(null, "", "/");
    authFlowStore.set(null);
    sessionStore.set({ status: "guest" });
    render(<RequestComposer />);
    await act(async () => {});
    const field = screen.getByLabelText<HTMLTextAreaElement>("Що потрібно створити?");
    fireEvent.change(field, { target: { value: draft.text } });
    fireEvent.keyDown(field, { key: "Enter", isComposing: true });
    fireEvent.keyDown(field, { key: "Enter", shiftKey: true });
    expect(specialistListStore.get().status).toBe("closed");
    fireEvent.keyDown(field, { key: "Enter" });
    await waitFor(() => expect(specialistListStore.get().status).toBe("open"));
    expect(authFlowStore.get()).toBeNull();
    expect(loadDraft()).toMatchObject({ draft: { text: draft.text }, pending: false });
    expect(mocks.publish).not.toHaveBeenCalled();
  });

  it("вимикає зовнішній доступ навіть якщо статус каналу недоступний", async () => {
    authFlowStore.set(null);
    sessionStore.set({ status: "guest" });
    saveDraft({ ...draft, channelOptIn: true }, false);
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("Offline")));
    render(<RequestComposer />);
    const audience = await screen.findByRole("button", { name: "За лінком" });
    expect(screen.queryByRole("switch", { name: "Зовнішній доступ" })).toBeNull();
    fireEvent.click(audience);
    const sharing = await screen.findByRole("switch", { name: "Зовнішній доступ", checked: true });
    fireEvent.click(sharing);
    expect(await screen.findByText("Запит побачать виконавці Findlyfy.")).toBeTruthy();
    expect(sharing.getAttribute("aria-checked")).toBe("false");
    fireEvent.keyDown(sharing, { key: "Escape" });
    expect(await screen.findByRole("button", { name: "Лише Findlyfy" })).toBeTruthy();
    expect(loadDraft()).toMatchObject({ draft: { channelOptIn: false }, pending: false });
    expect(authFlowStore.get()).toBeNull();
    expect(mocks.publish).not.toHaveBeenCalled();
  });

  it("ховає кнопку чернеток під час вводу й повертає її після закриття клавіатури", async () => {
    const viewport = Object.assign(new EventTarget(), { height: window.innerHeight, offsetTop: 0, scale: 1 });
    vi.stubGlobal("visualViewport", viewport);
    authFlowStore.set(null);
    sessionStore.set({ status: "guest" });
    saveDraft(draft, false);
    render(<RequestComposer />);
    const drafts = () => screen.queryByRole("button", { name: /Чернетки/ });
    await screen.findByRole("button", { name: /Чернетки/ });
    const resize = (height: number, scale = 1, offsetTop = 0) => {
      act(() => {
        Object.assign(viewport, { height, scale, offsetTop });
        viewport.dispatchEvent(new Event("resize"));
      });
    };
    resize(window.innerHeight - 300, 1, 200);
    expect(drafts()).toBeNull();
    resize(window.innerHeight);
    expect(drafts()).toBeTruthy();
    resize(window.innerHeight - 300, 1.6);
    expect(drafts()).toBeTruthy();
  });

  it("старий pending після Google вимагає повторного підтвердження", async () => {
    saveDraft(draft, true, { imported: true, attemptId: "legacy" });
    window.history.replaceState(null, "", "/?auth=google");
    authFlowStore.set(null);
    render(<RequestComposer />);
    const field = screen.getByLabelText<HTMLTextAreaElement>("Що потрібно створити?");
    await waitFor(() => expect(field.value).toBe(draft.text));
    expect(authFlowStore.get()).toBeNull();
    expect(loadDraft()?.pending).toBe(false);
    expect(mocks.publish).not.toHaveBeenCalled();
  });

  it("повернення з Google не замінює підтверджений опис новим із іншої вкладки", async () => {
    const original = confirmedDraft("original");
    expect(rememberGooglePublish(original)).toBe(true);
    confirmedDraft("replacement", { ...draft, text: "Інша задача" });
    window.history.replaceState(null, "", "/?auth=google");
    authFlowStore.set(null);
    render(<RequestComposer />);
    fireEvent.click(await screen.findByRole("button", { name: "Відновити чернетку" }));
    await waitFor(() => expect(screen.getByLabelText<HTMLTextAreaElement>("Що потрібно створити?").value).toBe("Інша задача"));
    expect(loadDraft()?.pending).toBe(false);
    expect(authFlowStore.get()).toBeNull();
    expect(mocks.publish).not.toHaveBeenCalled();
  });

  it("захищає чернетку від правок під час завантаження форми входу", async () => {
    window.localStorage.clear();
    authFlowStore.set(null);
    sessionStore.set({ status: "guest" });
    render(<RequestComposer />);
    await act(async () => { draftLinkStore.set({ kind: "incoming", draft, sourceId: "rdl_0000000000000001" }); });
    const field = screen.getByLabelText<HTMLTextAreaElement>("Що потрібно створити?");
    expect(field.value).toBe(draft.text);
    fireEvent.click(screen.getByRole("button", { name: "Увійти й опублікувати запит" }));
    expect(field.matches(":disabled")).toBe(true);
    fireEvent.change(field, { target: { value: "Пізня правка" } });
    expect(field.value).toBe(draft.text);
    expect(loadDraft()).toMatchObject({ draft: { text: draft.text }, pending: true });
    expect(mocks.publish).not.toHaveBeenCalled();
  });

  it("після повернення з Google надсилає джерело тільки вибраної відредагованої копії", async () => {
    window.localStorage.clear();
    window.history.replaceState(null, "", "/draft-request");
    authFlowStore.set(null);
    sessionStore.set({ status: "guest" });
    saveDraft({ ...draft, text: "Власний запит" }, false);
    const first = "rdl_0000000000000001";
    const second = "rdl_0000000000000002";
    const sourceProof = `${first}.v2.${"a".repeat(64)}`;
    const otherProof = `${second}..${"b".repeat(64)}`;
    const edited = "Мій відредагований запит";
    const view = render(<RequestComposer />);
    await act(async () => { draftLinkStore.set({ kind: "incoming", draft, sourceId: first, sourceProof }); });
    const field = screen.getByLabelText<HTMLTextAreaElement>("Що потрібно створити?");
    expect(field.value).toBe(draft.text);
    fireEvent.change(field, { target: { value: edited } });
    fireEvent.blur(field);
    await act(async () => { draftLinkStore.set({ kind: "incoming", draft: { ...draft, text: "Інша копія" }, sourceId: second, sourceProof: otherProof }); });
    expect(loadDraft()?.sourceProof).toBe(otherProof);
    await act(async () => { draftLinkStore.set({ kind: "incoming", draft, sourceId: first, sourceProof }); });
    expect(field.value).toBe(edited);
    fireEvent.click(screen.getByRole("button", { name: "Увійти й опублікувати запит" }));
    const saved = loadDraft();
    if (!isConfirmedDraft(saved)) throw new Error("Missing confirmed draft");
    expect(saved).toMatchObject({ pending: true, sourceProof });
    expect(rememberGooglePublish(saved)).toBe(true);
    expect(readDraftStorage().drafts).toHaveLength(3);
    view.unmount();

    const post = vi.fn(async (_url: string, _init: RequestInit) => Response.json({ request: { ...draft, id: "req-source", text: edited } }));
    const actual = await vi.importActual<typeof AuthClient>("@/lib/auth/client");
    mocks.publish.mockImplementation(actual.publishRequest);
    vi.stubGlobal("fetch", post);
    try {
      authFlowStore.set(null);
      sessionStore.set({ status: "user", user });
      window.history.replaceState(null, "", "/?auth=google");
      render(<RequestComposer />);
      await waitFor(() => expect(authFlowStore.get()).toEqual({ mode: "publish", attemptId: saved.attemptId }));
      renderHook(() => useAuthPanel(vi.fn()));
      await waitFor(() => expect(post).toHaveBeenCalledOnce());
      const [url, options] = post.mock.calls[0];
      expect(url).toBe("/api/requests");
      expect(JSON.parse(String(options.body))).toMatchObject({ text: edited, sourceProof });
      await waitFor(() => expect(loadDraft()).toBeNull());
      expect(readDraftStorage().drafts.map(({ sourceProof }) => sourceProof)).toEqual([otherProof, undefined]);
    } finally { vi.unstubAllGlobals(); }
  });

  it("надсилає запит без джерела після відмови від статистики", async () => {
    const sourceProof = `rdl_0000000000000001.v2.${"a".repeat(64)}`;
    const post = vi.fn(async (_url: string, _init: RequestInit) => Response.json({ request: { ...draft, id: "req-denied" } }));
    const actual = await vi.importActual<typeof AuthClient>("@/lib/auth/client");
    writeConsent("denied");
    vi.stubGlobal("fetch", post);
    try {
      await actual.publishRequest(draft, sourceProof);
      expect(post).toHaveBeenCalledOnce();
      const [url, options] = post.mock.calls[0];
      expect(url).toBe("/api/requests");
      expect(JSON.parse(String(options.body))).toEqual(draft);
    } finally { vi.unstubAllGlobals(); }
  });

  it("після завантаження форми не публікує підмінену чернетку", async () => {
    const intent = { flow: authFlowStore.get(), savedDraft: loadDraft() };
    confirmedDraft("attempt-b", { ...draft, text: "Інша спроба" });
    const { result } = renderHook(() => useAuthPanel(vi.fn(), intent));
    await waitFor(() => expect(result.current.step).toBe("failed"));
    expect(mocks.publish).not.toHaveBeenCalled();
    expect(loadDraft()).toMatchObject({ attemptId: "attempt-b", pending: true });
  });

  it("невідомий результат POST не дозволяє сліпий повтор", async () => {
    mocks.publish.mockRejectedValueOnce(new ApiError("помилка мережі"));
    const { result } = renderHook(() => useAuthPanel(vi.fn()));
    await waitFor(() => expect(result.current.publishFailure).toBe("unknown"));
    await act(async () => result.current.publish());
    expect(mocks.publish).toHaveBeenCalledOnce();
    expect(loadDraft()).toMatchObject({ draft, attemptId: "attempt-a", pending: true });
  });

  it("повторна активація до завершення першого POST не створює другого", async () => {
    let finish!: (value: object) => void;
    mocks.publish.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    const { result } = renderHook(() => useAuthPanel(vi.fn()));
    await waitFor(() => expect(result.current.step).toBe("publishing"));
    await act(async () => result.current.publish());
    expect(mocks.publish).toHaveBeenCalledOnce();
    await act(async () => finish({ ...draft, id: "req-test", status: "open" }));
    expect(loadDraft()).toBeNull();
  });

  it("завершення старого POST не знімає блокування нового", async () => {
    let finishOld!: (value: never) => void;
    let finishNew!: (value: never) => void;
    const old = publishDraftAttempt(confirmedDraft("attempt-a"), () => new Promise((resolve) => { finishOld = resolve; }));
    expect(draftPublicationStore.get()).toBe("attempt-a");
    const newer = publishDraftAttempt(confirmedDraft("attempt-b"), () => new Promise((resolve) => { finishNew = resolve; }));
    expect(draftPublicationStore.get()).toBe("attempt-b");
    finishOld({} as never);
    await old;
    expect(draftPublicationStore.get()).toBe("attempt-b");
    finishNew({} as never);
    await newer;
    expect(draftPublicationStore.get()).toBeNull();
  });

  it("помилка в панелі зберігає спробу для повтору", async () => {
    mocks.publish.mockRejectedValueOnce(new ApiError("тимчасова помилка", undefined, 429));
    mocks.publish.mockResolvedValueOnce({ ...draft, id: "req-test", status: "open" });
    const onPublished = vi.fn();
    const { result } = renderHook(() => useAuthPanel(onPublished));
    await waitFor(() => expect(result.current.step).toBe("failed"));
    expect(loadDraft()?.attemptId).toBe("attempt-a");
    expect(loadDraft()?.pending).toBe(true);
    expect(draftAttemptStore.get()).toBeNull();
    await act(async () => result.current.publish());
    expect(onPublished).toHaveBeenCalledOnce();
    expect(loadDraft()).toBeNull();
    expect(draftAttemptStore.get()).toEqual({ attemptId: "attempt-a", result: "published" });
  });

});
