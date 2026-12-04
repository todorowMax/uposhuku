import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isChunkLoadError, reloadOnceForChunkError } from "@/lib/ui/chunk-reload";

describe("isChunkLoadError", () => {
  it.each([
    ["ChunkLoadError", "Failed to load chunk /_next/static/chunks/06-r6tz1-459l.js from module 964893"],
    ["Error", "Loading chunk 7553 failed.\n(missing: https://findlyfy.com/_next/static/chunks/e919c1aa.js)"],
    ["TypeError", "error loading dynamically imported module: https://findlyfy.com/_next/static/chunks/a.js"],
  ])("recognises %s", (name, message) => {
    expect(isChunkLoadError({ name, message })).toBe(true);
  });

  it("ignores other errors, WebGL included", () => {
    expect(isChunkLoadError({ name: "Error", message: "WebGL2 is required to display this map." })).toBe(false);
    expect(isChunkLoadError({ name: "TypeError", message: "Cannot read properties of undefined" })).toBe(false);
  });
});

describe("reloadOnceForChunkError", () => {
  const store = new Map<string, string>();
  const reload = vi.fn();

  beforeEach(() => {
    store.clear();
    reload.mockClear();
    vi.stubGlobal("window", {
      sessionStorage: { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => void store.set(key, value) },
      location: { reload },
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("reloads the first time and not again within a minute", () => {
    expect(reloadOnceForChunkError(1_000_000)).toBe(true);
    expect(reloadOnceForChunkError(1_030_000)).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("reloads again after the gap", () => {
    reloadOnceForChunkError(1_000_000);
    expect(reloadOnceForChunkError(1_061_000)).toBe(true);
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it("does not reload when storage is blocked, so it cannot loop", () => {
    vi.stubGlobal("window", {
      sessionStorage: {
        getItem: () => {
          throw new Error("blocked");
        },
      },
      location: { reload },
    });
    expect(reloadOnceForChunkError(1_000_000)).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });
});
