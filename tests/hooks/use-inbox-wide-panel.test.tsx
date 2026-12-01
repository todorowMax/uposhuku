import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const motion = vi.hoisted(() => ({ size: "wide" as "compact" | "wide", toggleSize: vi.fn() }));
vi.mock("@/lib/chat/client", async () => {
  const { createStore } = await import("@/lib/store");
  return { fetchConversations: vi.fn(async () => []), openConversation: vi.fn(), conversationsStore: createStore([]) };
});
vi.mock("@/lib/realtime/client", () => ({ startPolling: () => () => undefined }));
vi.mock("@/components/chat/inbox/use-inbox-motion", () => ({ useInboxMotion: () => ({ buttonRef: { current: null }, panelRef: { current: null }, innerRef: { current: null }, close: vi.fn(), ...motion }) }));
vi.mock("@/lib/ui/use-keyboard-inset", () => ({ useKeyboardInset: () => undefined }));
vi.mock("@/lib/ui/use-layer-history", () => ({ useLayerHistory: () => undefined }));

import { useInbox } from "@/components/chat/inbox/use-inbox";
import { bumpPanels, chatWideStore, panelCountStore } from "@/lib/ui/chat-window";

/** Вікно від 1100px чи вужче: єдиний медіазапит, який читає хук. */
const screenIs = (roomy: boolean) =>
  vi.stubGlobal("matchMedia", () => ({ matches: roomy, addEventListener: () => undefined, removeEventListener: () => undefined }));

const openWithPanel = () => {
  const hook = renderHook(() => useInbox());
  act(() => hook.result.current.setOpen(true));
  act(() => bumpPanels(1));
  return hook;
};

beforeEach(() => {
  motion.size = "wide";
  motion.toggleSize.mockReset();
});
afterEach(() => {
  cleanup();
  panelCountStore.set(0);
  vi.unstubAllGlobals();
});

describe("useInbox: розгорнутий чат і панель угоди", () => {
  it("від 1100px чат лишається розгорнутим, поки панель стоїть поруч", () => {
    screenIs(true);
    openWithPanel();
    expect(motion.toggleSize).not.toHaveBeenCalled();
  });

  it("вужче 1100px панель лягає на чат, тож він стискається", () => {
    screenIs(false);
    openWithPanel();
    expect(motion.toggleSize).toHaveBeenCalled();
  });

  it("панель дізнається, що чат розгорнутий, і забуває це, коли чат закрито", () => {
    screenIs(true);
    const hook = openWithPanel();
    expect(chatWideStore.get()).toBe(true);
    act(() => hook.result.current.setOpen(false));
    expect(chatWideStore.get()).toBe(false);
  });

  it("компактний чат поруч із панеллю не вважається розгорнутим", () => {
    screenIs(true);
    motion.size = "compact";
    openWithPanel();
    expect(chatWideStore.get()).toBe(false);
    expect(motion.toggleSize).not.toHaveBeenCalled();
  });
});
