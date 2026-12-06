import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { writeConsent } from "@/kit/telemetry/client/consent";
import { RequestComposer } from "@/components/composer/request-composer";
import { draftLinkStore } from "@/lib/requests/draft-link-client";
import { draftPublicationStore, publishDraftAttempt } from "@/lib/requests/draft-lifecycle";
import { useAuthPanel } from "@/components/auth/use-auth-panel";
import { ApiError, authFlowStore, sessionStore } from "@/lib/auth/client";
import type * as AuthClient from "@/lib/auth/client";
import { draftAttemptStore } from "@/lib/requests/draft-lifecycle";
import { loadDraft, readDraftStorage, saveDraft } from "@/lib/requests/draft";

const mocks = vi.hoisted(() => ({ publish: vi.fn(), phone: vi.fn() }));
vi.mock("@/lib/auth/client", async (original) => ({ ...(await original<typeof AuthClient>()), publishRequest: mocks.publish }));
vi.mock("@/lib/phone/client", () => ({ askPhone: mocks.phone }));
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
vi.mock("@/components/composer/request-params", () => ({
  EMPTY_PARAMS: { budget: null, deadline: null, deadlineDate: null, cityId: null, remote: false, channel: true },
  RequestParams: () => null,
}));

const draft = { text: "Манікюр у Києві", tags: [], files: [], budget: null, channelOptIn: false };
const user = { id: "u1", name: null, email: "test@example.com", via: "email" } as const;
beforeEach(() => {
  window.localStorage.clear();
  saveDraft(draft, true, { imported: true, attemptId: "attempt-a" });
  authFlowStore.set({ mode: "publish" });
  sessionStore.set({ status: "user", user });
  draftAttemptStore.set(null);
  draftPublicationStore.set(null);
  draftLinkStore.set({ kind: "idle" });
  mocks.publish.mockReset();
  mocks.phone.mockReset();
  window.matchMedia = vi.fn().mockReturnValue({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() });
});
afterEach(() => cleanup());

describe("завершення публікації чернетки", () => {
  it("очікування телефону не є скасуванням; відмова завершує правильну спробу", async () => {
    let answer!: (verified: boolean) => void;
    mocks.phone.mockImplementation(() => new Promise<boolean>((resolve) => { answer = resolve; }));
    mocks.publish.mockRejectedValue(new ApiError("phone", "phone_required"));
    renderHook(() => useAuthPanel(vi.fn()));
    await waitFor(() => expect(mocks.phone).toHaveBeenCalledOnce());
    expect(loadDraft()?.pending).toBe(true);
    expect(draftAttemptStore.get()).toBeNull();
    await act(async () => answer(false));
    expect(draftAttemptStore.get()).toEqual({ attemptId: "attempt-a", result: "cancelled" });
    expect(mocks.publish).toHaveBeenCalledOnce();
  });

  it("після телефону захищає поле під час POST і повертає текст після помилки", async () => {
    window.localStorage.clear();
    authFlowStore.set(null);
    sessionStore.set({ status: "guest" });
    let rejectPost!: (error: Error) => void;
    mocks.publish.mockRejectedValueOnce(new ApiError("phone", "phone_required"));
    mocks.publish.mockImplementationOnce(() => new Promise((_resolve, reject) => { rejectPost = reject; }));
    mocks.phone.mockResolvedValue(true);
    render(<RequestComposer />);
    act(() => draftLinkStore.set({ kind: "incoming", draft, sourceId: "rdl_0000000000000001" }));
    const field = screen.getByLabelText("Що потрібно створити?") as HTMLTextAreaElement;
    await waitFor(() => expect(field.value).toBe(draft.text));
    fireEvent.submit(field.closest("form")!);
    sessionStore.set({ status: "user", user });
    renderHook(() => useAuthPanel(vi.fn()));
    await waitFor(() => expect(mocks.publish).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(field.matches(":disabled")).toBe(true));
    fireEvent.change(field, { target: { value: "Спроба змінити" } });
    expect(field.value).toBe(draft.text);
    expect(loadDraft()?.draft.text).toBe(draft.text);
    await act(async () => rejectPost(new Error("network")));
    await waitFor(() => expect(field.matches(":disabled")).toBe(false));
    expect(field.value).toBe(draft.text);
    expect(loadDraft()?.pending).toBe(false);
  });

  it("захищає чернетку від правок під час завантаження форми входу", async () => {
    window.localStorage.clear();
    authFlowStore.set(null);
    sessionStore.set({ status: "guest" });
    render(<RequestComposer />);
    await act(async () => { draftLinkStore.set({ kind: "incoming", draft, sourceId: "rdl_0000000000000001" }); });
    const field = screen.getByLabelText<HTMLTextAreaElement>("Що потрібно створити?");
    expect(field.value).toBe(draft.text);
    fireEvent.submit(field.closest("form")!);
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
    fireEvent.submit(field.closest("form")!);
    expect(loadDraft()).toMatchObject({ pending: true, sourceProof });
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
      await waitFor(() => expect(authFlowStore.get()).toEqual({ mode: "publish" }));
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
    saveDraft({ ...draft, text: "Інша спроба" }, true, { attemptId: "attempt-b" });
    const { result } = renderHook(() => useAuthPanel(vi.fn(), intent));
    await waitFor(() => expect(result.current.step).toBe("failed"));
    expect(mocks.publish).not.toHaveBeenCalled();
    expect(loadDraft()).toMatchObject({ attemptId: "attempt-b", pending: true });
  });

  it("завершення старого POST не знімає блокування нового", async () => {
    let finishOld!: (value: never) => void;
    let finishNew!: (value: never) => void;
    const old = publishDraftAttempt(draft, "attempt-a", () => new Promise((resolve) => { finishOld = resolve; }));
    expect(draftPublicationStore.get()).toBe("attempt-a");
    saveDraft(draft, true, { imported: true, attemptId: "attempt-b" });
    const newer = publishDraftAttempt(draft, "attempt-b", () => new Promise((resolve) => { finishNew = resolve; }));
    expect(draftPublicationStore.get()).toBe("attempt-b");
    finishOld({} as never);
    await old;
    expect(draftPublicationStore.get()).toBe("attempt-b");
    finishNew({} as never);
    await newer;
    expect(draftPublicationStore.get()).toBeNull();
  });

  it("помилка в панелі зберігає спробу для повтору", async () => {
    mocks.publish.mockRejectedValueOnce(new ApiError("тимчасова помилка"));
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

  it("застарілий результат перевірки телефону не надсилає нову спробу", async () => {
    let answer!: (verified: boolean) => void;
    mocks.phone.mockImplementation(() => new Promise<boolean>((resolve) => { answer = resolve; }));
    mocks.publish.mockRejectedValueOnce(new ApiError("phone", "phone_required"));
    renderHook(() => useAuthPanel(vi.fn()));
    await waitFor(() => expect(mocks.phone).toHaveBeenCalledOnce());
    saveDraft({ ...draft, text: "Нова задача" }, true, { imported: true, attemptId: "attempt-b" });
    await act(async () => answer(true));
    expect(mocks.publish).toHaveBeenCalledOnce();
    expect(loadDraft()?.attemptId).toBe("attempt-b");
    expect(draftAttemptStore.get()).toBeNull();
  });
});
