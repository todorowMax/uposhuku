import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ConversationDto } from "@/lib/chat/types";
import type { SendResult } from "@/lib/chat/send-result";
import { DELETED_NAME } from "@/lib/account/deletion";

const mocks = vi.hoisted(() => ({
  send: vi.fn<(text: string, photoIds: string[]) => Promise<SendResult>>(),
  clearPhotos: vi.fn(),
  onType: vi.fn(),
  deals: [] as { id: string }[],
}));

vi.mock("@/lib/chat/client", () => ({
  useRemoteChat: () => ({ loaded: true, error: false, lines: [], send: mocks.send, onType: mocks.onType }),
}));
vi.mock("@/components/chat/inbox/use-read-mark", () => ({ useReadMark: () => undefined }));
vi.mock("@/components/chat/inbox/use-feed-scroll", () => ({ useFeedScroll: () => ({}) }));
vi.mock("@/components/chat/inbox/use-propose-intent", () => ({ useProposeIntent: () => undefined }));
vi.mock("@/components/chat/inbox/use-thread-deals", () => ({ useThreadDeals: () => ({ deals: mocks.deals, ready: true }) }));
vi.mock("@/components/chat/inbox/use-photo-staging", () => ({
  usePhotoStaging: () => ({
    ready: [{ tempId: "t1", preview: "", id: "att_1" }],
    uploading: false,
    clearPhotos: mocks.clearPhotos,
    photos: [],
    photoError: null,
    fileRef: { current: null },
    addFiles: vi.fn(),
    removePhoto: vi.fn(),
  }),
}));

import { useThread } from "@/components/chat/inbox/use-thread";

const conversation = { id: "c1", performerId: "me-u2", role: "customer", other: { name: "Оля" } } as unknown as ConversationDto;
const setup = () => renderHook(() => useThread(conversation, vi.fn()));

beforeEach(() => {
  mocks.send.mockReset();
  mocks.clearPhotos.mockReset();
  mocks.onType.mockReset();
  mocks.deals.length = 0;
});

describe("useThread: відправка", () => {
  it("після успіху чистить поле й фото", async () => {
    mocks.send.mockResolvedValue({ ok: true });
    const { result } = setup();
    act(() => result.current.type("Привіт"));
    await act(async () => {
      await result.current.submit();
    });
    expect(mocks.send).toHaveBeenCalledWith("Привіт", ["att_1"]);
    expect(result.current.draft).toBe("");
    expect(mocks.clearPhotos).toHaveBeenCalledTimes(1);
    expect(result.current.sendError).toBeNull();
  });

  it("після відмови лишає текст і фото та показує причину", async () => {
    mocks.send.mockResolvedValue({ ok: false, status: 500 });
    const { result } = setup();
    act(() => result.current.type("Привіт"));
    await act(async () => {
      await result.current.submit();
    });
    expect(result.current.draft).toBe("Привіт");
    expect(mocks.clearPhotos).not.toHaveBeenCalled();
    expect(result.current.sendError).toBeTruthy();
  });

  it("другий Enter під час відправки не шле удруге", async () => {
    let finish: (value: SendResult) => void = () => undefined;
    mocks.send.mockImplementation(() => new Promise<SendResult>((resolve) => (finish = resolve)));
    const { result } = setup();
    act(() => result.current.type("Привіт"));
    await act(async () => {
      void result.current.submit();
      void result.current.submit();
    });
    expect(mocks.send).toHaveBeenCalledTimes(1);
    await act(async () => finish({ ok: true }));
    expect(result.current.draft).toBe("");
  });
});

describe("useThread: співрозмовник видалив акаунт", () => {
  it("рядок угоди не відкриває форму умов, а без видалення відкриває", () => {
    const gone = { ...conversation, other: { name: DELETED_NAME } } as unknown as ConversationDto;
    const live = { ...conversation, other: { name: "Олена" } } as unknown as ConversationDto;
    const goneHook = renderHook(() => useThread(gone, vi.fn()));
    act(() => goneHook.result.current.openDeals());
    expect(goneHook.result.current.screen).toBeNull();
    const liveHook = renderHook(() => useThread(live, vi.fn()));
    act(() => liveHook.result.current.openDeals());
    expect(liveHook.result.current.screen).toEqual({ kind: "terms" });
  });
});

describe("useThread: закладка незавершених умов", () => {
  it("зʼявляється після закриття без надсилання й відкриває ту саму форму", () => {
    const { result } = setup();
    expect(result.current.resumeForm).toBeNull();
    act(() => result.current.openDeals());
    expect(result.current.resumeForm).toBeNull();
    act(() => result.current.closeScreen(false));
    expect(result.current.form).toBe("terms");
    act(() => result.current.resumeForm?.());
    expect(result.current.screen).toEqual({ kind: "terms" });
  });

  it("зникає, коли умови надіслано", () => {
    const { result } = setup();
    act(() => result.current.openDeals());
    act(() => {
      result.current.finishForm();
      result.current.setScreen(null);
    });
    expect(result.current.form).toBeNull();
    expect(result.current.resumeForm).toBeNull();
  });
});

describe("useThread: повторний клік по угоді", () => {
  it("рядок угоди відкриває її, а другий клік закриває", () => {
    mocks.deals.push({ id: "d1" });
    const { result } = setup();
    act(() => result.current.pressDealRow());
    expect(result.current.screen).toEqual({ kind: "deal", id: "d1" });
    act(() => result.current.pressDealRow());
    expect(result.current.screen).toBeNull();
  });

  it("номер у стрічці закриває відкриту угоду, а інший номер міняє її без закриття", () => {
    mocks.deals.push({ id: "d1" }, { id: "d2" });
    const { result } = setup();
    act(() => result.current.setScreen({ kind: "deal", id: "d1" }));
    act(() => result.current.toggleDeal("d2"));
    expect(result.current.screen).toEqual({ kind: "deal", id: "d2" });
    act(() => result.current.toggleDeal("d2"));
    expect(result.current.screen).toBeNull();
  });
});

describe("useThread: вихід панелі угоди", () => {
  it("закрита панель лишається в розмітці, доки не скінчить рух", () => {
    mocks.deals.push({ id: "d1" });
    const { result } = setup();
    act(() => result.current.setScreen({ kind: "deal", id: "d1" }));
    act(() => result.current.closeScreen(false));
    expect(result.current.selectedDeal).toBeUndefined();
    expect(result.current.shownDeal?.id).toBe("d1");
    act(() => result.current.dropClosedDeal());
    expect(result.current.shownDeal).toBeUndefined();
  });
});
