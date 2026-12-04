import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AccountMenu } from "@/components/account/account-menu";

vi.mock("@/components/account/use-account-menu", () => ({ useAccountMenu: () => [] }));
vi.mock("@/lib/telegram/use-telegram", () => ({ useTelegramMissing: () => false }));
const reportError = vi.hoisted(() => vi.fn());
vi.mock("@/kit/telemetry/client", () => ({ reportError }));
vi.mock("@/lib/fees/client", () => ({ refreshFees: vi.fn() }));
vi.mock("@/lib/ui/use-media-query", () => ({ useMediaQuery: () => true }));
vi.mock("@/lib/ui/use-layer-history", () => ({ openAfterLayers: (run: () => void) => run() }));

afterEach(cleanup);

describe("кнопка акаунта", () => {
  it("з фото профілю показує його замість літери", () => {
    const { container } = render(<AccountMenu initial="О" photo="/api/uploads/photos/u1/a.webp" name="Олена" email="o@example.com" />);
    expect(container.querySelector("img")?.getAttribute("src")).toBe("/api/uploads/photos/u1/a.webp");
    expect(screen.getByRole("button", { name: /Акаунт/ }).textContent).not.toContain("О");
  });

  it("без фото лишається літера", () => {
    const { container } = render(<AccountMenu initial="О" name="Олена" email="o@example.com" />);
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByRole("button", { name: /Акаунт/ }).textContent).toContain("О");
  });

  it("якщо картинка не завантажилась, повертається літера", () => {
    const { container } = render(<AccountMenu initial="О" photo="https://lh3.googleusercontent.com/a/x" name="Олена" email="o@example.com" />);
    const image = container.querySelector("img");
    expect(image?.getAttribute("referrerpolicy")).toBe("no-referrer");
    fireEvent.error(image as HTMLImageElement);
    expect(reportError).toHaveBeenCalledWith(expect.objectContaining({ event: "account_photo_failed", detail: expect.objectContaining({ source: "google" }) }));
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByRole("button", { name: /Акаунт/ }).textContent).toContain("О");
  });
});
