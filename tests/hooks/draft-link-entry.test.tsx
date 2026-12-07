import { StrictMode } from "react";
import { act, cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DraftLinkEntry } from "@/components/composer/draft-link-entry";
import { draftLinkStore, retryDraftLink } from "@/lib/requests/draft-link-client";
import { authFlowStore } from "@/lib/auth/client";
import { loadDraft, saveDraft } from "@/lib/requests/draft";
import { trackDraftStage } from "@/lib/telemetry/track-draft-stage";

vi.mock("@/lib/telemetry/track-draft-stage", () => ({ trackDraftStage: vi.fn() }));

const draft = { text: "Манікюр у Києві", tags: [{ id: "beauty", label: "Краса" }], files: [], budget: null, deadline: null, deadlineDate: null, cityId: "kyiv", channelOptIn: false };
const token = "A".repeat(32);
const sourceId = "rdl_1234567890abcdef";

beforeEach(() => {
  vi.mocked(trackDraftStage).mockClear();
  window.localStorage.clear();
  authFlowStore.set(null);
  draftLinkStore.set({ kind: "idle" });
  window.history.replaceState(null, "", `/draft-request?auth=google#${token}`);
});
afterEach(async () => {
  cleanup();
  await new Promise((resolve) => setTimeout(resolve, 5));
  vi.unstubAllGlobals();
});

describe("підготовлена чернетка", () => {
  it("прибирає fragment до read-only POST та один раз обробляє Strict Mode", async () => {
    const fetcher = vi.fn(async (_url: string) => {
      expect(window.location.hash).toBe("");
      return new Response(JSON.stringify({ draft, sourceId, expiresAt: Date.now() + 1000 }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetcher);
    render(<StrictMode><DraftLinkEntry /></StrictMode>);
    await waitFor(() => expect(draftLinkStore.get().kind).toBe("incoming"));
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0][0]).toBe("/api/request-draft-links/resolve");
    expect(vi.mocked(trackDraftStage).mock.calls).toEqual([["draft_link_loaded", sourceId]]);
    expect(authFlowStore.get()).toBeNull();
    expect(window.localStorage.length).toBe(0);
  });

  it("пізня відповідь старого посилання не відкриває його після нового", async () => {
    const complete: Array<(value: Response) => void> = [];
    const fetcher = vi.fn(() => new Promise<Response>((resolve) => complete.push(resolve)));
    vi.stubGlobal("fetch", fetcher);
    render(<DraftLinkEntry />);
    await waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
    await act(async () => {
      window.history.replaceState(null, "", `/draft-request#${"B".repeat(32)}`);
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    const newest = { draft: { ...draft, text: "Новіший запит" }, sourceId, sourceProof: `${sourceId}.v2.${"a".repeat(64)}` };
    await act(async () => complete[1](Response.json({ ...newest, expiresAt: Date.now() + 1000 })));
    await act(async () => complete[0](Response.json({ draft, sourceId: "rdl_1234567890abcded", expiresAt: Date.now() + 1000 })));
    expect(draftLinkStore.get()).toEqual({ kind: "incoming", ...newest });
    expect(vi.mocked(trackDraftStage).mock.calls).toEqual([["draft_link_loaded", sourceId]]);
  });

  it("не віддає прострочену копію у форму й дозволяє повторити завантаження", async () => {
    const response = (expiresAt: number) => new Response(JSON.stringify({ draft, sourceId, expiresAt }), { status: 200 });
    const fetcher = vi.fn()
      .mockResolvedValueOnce(response(Date.now() - 10_000))
      .mockResolvedValueOnce(response(Date.now() + 10_000));
    vi.stubGlobal("fetch", fetcher);
    render(<DraftLinkEntry />);
    await waitFor(() => expect(draftLinkStore.get()).toEqual({ kind: "error", retryable: true }));
    expect(trackDraftStage).not.toHaveBeenCalled();
    expect(window.location.hash).toBe("");
    act(() => retryDraftLink());
    await waitFor(() => expect(draftLinkStore.get().kind).toBe("incoming"));
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(loadDraft()).toBeNull();
  });

  it("не звертається до API після закриття сторінки під час завантаження резолвера", async () => {
    const fetcher = vi.fn(async () => new Response(null, { status: 404 }));
    vi.stubGlobal("fetch", fetcher);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      const view = render(<DraftLinkEntry />);
      expect(draftLinkStore.get().kind).toBe("loading");
      await act(async () => {
        view.unmount();
        await new Promise<void>((resolve) => setImmediate(resolve));
      });
      expect(fetcher).not.toHaveBeenCalled();
      await act(async () => { await vi.runOnlyPendingTimersAsync(); });
      expect(draftLinkStore.get().kind).toBe("idle");
    } finally { vi.useRealTimers(); }
  });

  it("не застосовує відповідь, що повернулась після закриття сторінки", async () => {
    let complete!: (response: Response) => void;
    const fetcher = vi.fn((_url: string, _init: RequestInit) => new Promise<Response>((resolve) => { complete = resolve; }));
    vi.stubGlobal("fetch", fetcher);
    const view = render(<DraftLinkEntry />);
    await waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
    const signal = fetcher.mock.calls[0][1].signal;
    await act(async () => {
      view.unmount();
      complete(new Response(JSON.stringify({ draft, sourceId, expiresAt: Date.now() + 10_000 })));
      await new Promise((resolve) => setTimeout(resolve, 5));
    });
    expect(signal?.aborted).toBe(true);
    expect(draftLinkStore.get().kind).toBe("idle");
  });

  it("не приймає пошкоджену або завелику локальну чернетку", () => {
    window.localStorage.setItem("vm:request-draft", JSON.stringify({ pending: false, draft: { ...draft, tags: [null] } }));
    expect(loadDraft()).toBeNull();
    window.localStorage.setItem("vm:request-draft", "x".repeat(32001));
    expect(loadDraft()).toBeNull();
    expect(saveDraft(draft, false)).toBe(false);
    expect(loadDraft()).toBeNull();
    expect(window.localStorage.getItem("vm:request-draft")).toBe("x".repeat(32001));
  });
});
