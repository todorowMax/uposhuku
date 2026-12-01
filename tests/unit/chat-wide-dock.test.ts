import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const css = read("app/styles/chat-window.css");

describe("розгорнутий чат поруч із панеллю угоди (app/styles/chat-window.css)", () => {
  it("кнопка «Розгорнути» не ховається, поки панель відкрита", () => {
    expect(css).not.toMatch(/\.inbox-expand\s*\{\s*display: none/);
  });

  it("панель відступає на ширину чату, що займає решту поруч із нею, і стає його висоти", () => {
    expect(css).toMatch(/\[data-chat-wide\] \{\s*right: calc\(16px \+ var\(--chat-docked-wide-width\)\);\s*height: var\(--chat-wide-height\);/);
    expect(read("app/styles/tokens.css")).toContain("--chat-docked-wide-width: min(var(--chat-wide-width), calc(100vw - 32px - var(--chat-width)));");
  });

  it("чату вужче 720px лишається одна колонка з кнопкою назад до списку", () => {
    const narrow = css.slice(css.indexOf("@container chat (width < 720px)"));
    expect(narrow).toMatch(/\[data-view="thread"\] \.inbox-side,[\s\S]*?display: none;/);
    expect(narrow).toMatch(/\[data-view="thread"\] \.inbox-back \{\s*display: grid;/);
  });
});
