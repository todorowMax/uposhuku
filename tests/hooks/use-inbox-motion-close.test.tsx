import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Рух підміняємо на межі: тест дивиться, який вихід вибрано і що він захоплює.
const moves = vi.hoisted(() => ({ exits: [] as { targets: unknown; edge: string; done: () => void }[], timelines: 0 }));
vi.mock("@/lib/ui/transitions", () => ({
  exitLayer: (targets: unknown, edge: string, done: () => void) => moves.exits.push({ targets, edge, done }),
}));
vi.mock("gsap", () => {
  const timeline = () => {
    moves.timelines += 1;
    const chain = { set: () => chain, to: () => chain, fromTo: () => chain, kill: () => undefined };
    return chain;
  };
  return { gsap: { timeline, set: () => undefined } };
});

import { useInboxMotion } from "@/components/chat/inbox/use-inbox-motion";
import { bumpPanels, panelCountStore } from "@/lib/ui/chat-window";

const viewport = ({ phone = false, reduced = false } = {}) =>
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: (phone && query.includes("max-width: 767px")) || (reduced && query.includes("prefers-reduced-motion")),
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));

const mount = () => {
  const setOpen = vi.fn();
  const hook = renderHook(() => useInboxMotion(false, setOpen));
  const panel = document.createElement("div");
  document.body.appendChild(panel);
  hook.result.current.panelRef.current = panel;
  hook.result.current.buttonRef.current = document.createElement("button");
  return { hook, panel, setOpen };
};

const dealPanel = () => {
  const screen = document.createElement("div");
  screen.className = "ui-screen";
  screen.dataset.desktop = "panel";
  screen.dataset.chat = "open";
  document.body.appendChild(screen);
  bumpPanels(1);
  return screen;
};

beforeEach(() => {
  moves.exits.length = 0;
  moves.timelines = 0;
  viewport();
});
afterEach(() => {
  cleanup();
  panelCountStore.set(0);
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

describe("закриття чату", () => {
  it("з панеллю угоди обидва вікна виходять разом праворуч, без стискання порожнього вікна в кнопку", () => {
    const { hook, panel, setOpen } = mount();
    const screen = dealPanel();
    act(() => hook.result.current.close());
    expect(moves.timelines).toBe(0);
    expect(moves.exits).toHaveLength(1);
    expect(moves.exits[0].targets).toEqual([panel, screen]);
    expect(moves.exits[0].edge).toBe("right");
    expect(setOpen).not.toHaveBeenCalled();
    act(() => moves.exits[0].done());
    expect(setOpen).toHaveBeenCalledWith(false);
  });

  it("розгорнуте вікно без панелі теж виходить шаром", () => {
    const { hook, panel } = mount();
    act(() => hook.result.current.toggleSize());
    moves.timelines = 0;
    act(() => hook.result.current.close());
    expect(moves.timelines).toBe(0);
    expect(moves.exits[0].targets).toEqual([panel]);
  });

  it("компактне вікно без панелі повертається в кнопку", () => {
    const { hook } = mount();
    act(() => hook.result.current.close());
    expect(moves.exits).toHaveLength(0);
    expect(moves.timelines).toBe(1);
  });

  it("з prefers-reduced-motion лишається тільки вихід шаром (пресет лише гасить)", () => {
    viewport({ reduced: true });
    const { hook } = mount();
    act(() => hook.result.current.close());
    expect(moves.timelines).toBe(0);
    expect(moves.exits).toHaveLength(1);
  });

  it("на телефоні закривається одразу", () => {
    viewport({ phone: true });
    const { hook, setOpen } = mount();
    act(() => hook.result.current.close());
    expect(moves.exits).toHaveLength(0);
    expect(setOpen).toHaveBeenCalledWith(false);
  });
});
