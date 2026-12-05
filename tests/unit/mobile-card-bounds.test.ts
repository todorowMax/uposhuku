import { afterEach, describe, expect, it, vi } from "vitest";
import { placeMobileCard } from "@/lib/maplibre/stack-edges";

const rect = ([left, top, width, height]: [number, number, number, number]) => ({
  left, top, width, height, right: left + width, bottom: top + height,
}) as DOMRect;

afterEach(() => vi.unstubAllGlobals());

describe("межі мобільної картки", () => {
  it("тримає картку під полем і фільтрами та над нижнім краєм", () => {
    const stack = [rect([16, 24, 343, 288]), rect([16, 320, 343, 40])];
    vi.stubGlobal("document", { querySelector: () => ({ children: stack.map((box) => ({ getBoundingClientRect: () => box })) }) });
    const styles = new Map<string, string>();
    const card = {
      offsetParent: { getBoundingClientRect: () => rect([0, 0, 375, 812]) },
      offsetLeft: 12, offsetTop: 316, offsetWidth: 351, offsetHeight: 416,
      style: { removeProperty: (key: string) => styles.delete(key), set maxHeight(value: string) { styles.set("max-height", value); } },
    } as unknown as HTMLElement;
    placeMobileCard(card, rect([0, 0, 375, 812]));
    const height = Number.parseFloat(styles.get("max-height") ?? "Infinity");
    expect(height).toBe(360);
    expect(732 - height).toBeGreaterThanOrEqual(360 + 12);
    expect(732).toBe(812 - 80);
  });
  it("перераховує межу після згортання, враховує початок карти і не задає від’ємну висоту", () => {
    let stackBottom = 460;
    vi.stubGlobal("document", { querySelector: () => ({ children: [
      { getBoundingClientRect: () => rect([116, 124, 343, stackBottom - 124]) },
    ] }) });
    const styles = new Map<string, string>();
    const card = {
      offsetParent: { getBoundingClientRect: () => rect([100, 100, 375, 812]) },
      offsetLeft: 12, offsetTop: 316, offsetWidth: 351, offsetHeight: 416,
      style: { removeProperty: (key: string) => styles.delete(key), set maxHeight(value: string) { styles.set("max-height", value); } },
    } as unknown as HTMLElement;
    const bounds = rect([100, 100, 375, 812]);
    placeMobileCard(card, bounds);
    expect(styles.get("max-height")).toBe("360px");
    stackBottom = 250;
    placeMobileCard(card, bounds);
    expect(styles.get("max-height")).toBe("570px");
    stackBottom = 900;
    placeMobileCard(card, bounds);
    expect(styles.get("max-height")).toBe("0px");
  });

});
