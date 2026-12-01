// Radix знімає вміст після виходу, лише якщо ім'я анімації виходу відрізняється від входу. З тим самим ім'ям
// (`ui-screen-dock … reverse`) панель угоди зникала без руху.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync("app/styles/chat-window.css", "utf8");

const namesFor = (state: "open" | "closed") =>
  [...css.matchAll(new RegExp(`^\\s*\\.ui-screen\\[data-desktop="panel"\\][^{,]*\\[data-state="${state}"\\]\\s*\\{\\s*animation:\\s*([\\w-]+)`, "gm"))].map((match) => match[1]);

describe("вихід панелі угоди", () => {
  it("має свої анімації виходу: телефон, десктоп, стиковка й без руху", () => {
    const exits = namesFor("closed");
    expect(exits).toHaveLength(4);
    for (const name of exits) {
      expect(namesFor("open")).not.toContain(name);
      expect(["ui-screen-in", "ui-screen-rise", "ui-sheet-fade"]).not.toContain(name);
      expect(css).toContain(`@keyframes ${name}`);
    }
  });
});
