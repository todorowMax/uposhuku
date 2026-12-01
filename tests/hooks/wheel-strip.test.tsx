import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { PerformerShortCard } from "@/components/maplibre/performer-short-card";
import type { Performer } from "@/lib/map/types";

// Словник тегів вантажиться ліниво й переживав би тест.
vi.mock("@/components/maplibre/use-tag-labels", () => ({ useTagLabels: () => (tag: string) => tag }));

const performer = { id: "u1", name: "Слава", specialty: "Маркетинг", tags: ["a", "b", "c"], works: [] } as unknown as Performer;

const strip = () => {
  const { container } = render(<PerformerShortCard performer={performer} />);
  const node = container.querySelector<HTMLElement>(".short-card-tags")!;
  // jsdom не рахує розмірів: стрічка ширша за видиму частину.
  Object.defineProperties(node, { scrollWidth: { value: 400 }, clientWidth: { value: 300 } });
  return node;
};

afterEach(cleanup);

describe("теги короткої картки", () => {
  it("коліщатко миші гортає їх вбік і не крутить те, що під ними", () => {
    const node = strip();
    const passed = fireEvent.wheel(node, { deltaY: 40 });
    expect(node.scrollLeft).toBe(40);
    expect(passed).toBe(false);
  });

  it("на краю стрічки прокрутка йде далі", () => {
    const node = strip();
    expect(fireEvent.wheel(node, { deltaY: -40 })).toBe(true);
    expect(node.scrollLeft).toBe(0);
  });
});
