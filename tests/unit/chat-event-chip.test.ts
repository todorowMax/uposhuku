import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("../../app/styles/inbox.css", import.meta.url), "utf8");
const rule = (selector: string) => new RegExp(`\\n${selector.replace(".", "\\.")} \\{([^}]*)\\}`).exec(css)?.[1] ?? "";

describe("чип події угоди в стрічці", () => {
  it("не стискається й не переноситься: місце віддає текст події", () => {
    expect(rule(".dm-chip")).toMatch(/\bflex: none;/);
    expect(rule(".dm-chip")).toMatch(/\bwhite-space: nowrap;/);
    expect(rule(".dm-event p")).toMatch(/\bmin-width: 0;/);
  });
});
