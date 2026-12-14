import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hasWebGL2 } from "@/lib/maplibre/webgl-support";
import { markMapUnsupported, probeMapSupport, resetMapSupportForTests, getMapSupport } from "@/lib/map/map-unsupported";
import { ChromeReveal } from "@/components/map/chrome-reveal";
import { VibeMap } from "@/components/maplibre/vibe-map";

vi.mock("next/dynamic", () => ({ default: () => () => <div data-testid="scene" /> }));

const stubContext = (result: unknown) =>
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(((kind: string) => (kind === "webgl2" ? result : null)) as never);

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", fetchMock);
  resetMapSupportForTests();
  delete document.documentElement.dataset.chromeReady;
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("hasWebGL2", () => {
  it("false без контексту й коли getContext кидає, true з контекстом", () => {
    stubContext(null);
    expect(hasWebGL2()).toBe(false);
    vi.restoreAllMocks();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(hasWebGL2()).toBe(false);
    vi.restoreAllMocks();
    stubContext({ getExtension: () => null });
    expect(hasWebGL2()).toBe(true);
  });
});

describe("VibeMap без WebGL2", () => {
  it("лишає пошук доступним без відправки діагностики при GPC", () => {
    vi.stubGlobal("navigator", { globalPrivacyControl: true });
    stubContext(null);
    render(<VibeMap />);
    expect(screen.getByRole("button", { name: "Переглянути список" })).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("показує заглушку, не вантажить сцену й шле одну подію", () => {
    stubContext(null);
    render(<VibeMap />);
    expect(screen.getByText("Карта недоступна")).toBeTruthy();
    expect(screen.queryByTestId("scene")).toBeNull();
    expect(document.documentElement.dataset.mapUnsupported).toBe("true");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe("/api/map/unsupported");
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ reason: "no-webgl2" });
  });

  it("з WebGL2 вантажить сцену", () => {
    stubContext({ getExtension: () => null });
    render(<VibeMap />);
    expect(screen.getByTestId("scene")).toBeTruthy();
    expect(screen.queryByText("Карта недоступна")).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("збій ініціалізації в рантаймі перемикає на заглушку, подія одна", () => {
    stubContext({ getExtension: () => null });
    render(<VibeMap />);
    act(() => markMapUnsupported("init-failed"));
    act(() => markMapUnsupported("init-failed"));
    expect(screen.getByText("Карта недоступна")).toBeTruthy();
    expect(screen.queryByTestId("scene")).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("ChromeReveal", () => {
  it("дозволяє вводити запит до завантаження сцени", () => {
    render(<ChromeReveal />);
    expect(getMapSupport()).toBe("pending");
    expect(document.documentElement.dataset.chromeReady).toBe("true");
  });

  it("враховує банер навіть без підказок і прибирає відступ після його закриття", async () => {
    const observe = vi.fn();
    vi.stubGlobal("ResizeObserver", class {
      observe = observe;
      disconnect() {}
    });
    const root = document.documentElement;
    render(<ChromeReveal />);
    const banner = document.createElement("aside");
    banner.className = "consent-banner";
    Object.defineProperty(banner, "offsetTop", { value: window.innerHeight - 223 });
    document.body.appendChild(banner);
    try {
      await vi.waitFor(() => expect(root.style.getPropertyValue("--map-notice-height")).toBe("223px"));
      expect(observe).toHaveBeenCalledWith(banner);
    } finally {
      banner.remove();
    }
    await vi.waitFor(() => expect(root.style.getPropertyValue("--map-notice-height")).toBe(""));
  });

  it("відкриває панелі одразу, коли карта недоступна", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    render(<ChromeReveal />);
    expect(document.documentElement.dataset.chromeReady).toBe("true");
    act(() => {
      probeMapSupport();
      markMapUnsupported("init-failed");
    });
    expect(getMapSupport()).toBe("unsupported");
    return vi.waitFor(() => expect(document.documentElement.dataset.chromeReady).toBe("true"));
  });
});
