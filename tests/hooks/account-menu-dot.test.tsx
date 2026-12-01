import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const items = vi.hoisted(() => ({ list: [] as unknown[] }));
vi.mock("@/components/account/use-account-menu", () => ({ useAccountMenu: () => items.list }));
vi.mock("@/lib/ui/use-media-query", () => ({ useMediaQuery: () => true }));

import { AccountMenu } from "@/components/account/account-menu";
import { TelegramRow } from "@/components/account/parts/telegram-row";
import { telegramStore } from "@/lib/telegram/link-client";

const set = (linked: boolean) => act(() => telegramStore.set({ ...telegramStore.get(), loaded: true, available: true, linked }));

afterEach(cleanup);

describe("точка Telegram у меню й налаштуваннях", () => {
  it("описує кружок акаунта, поки не підключено", () => {
    set(false);
    render(<AccountMenu initial="О" name={null} email="a@b.c" />);
    const button = screen.getByRole("button", { name: "Акаунт a@b.c" });
    const note = button.getAttribute("aria-describedby");
    expect(document.getElementById(note!)?.textContent).toBe("Telegram не підключено");
    set(true);
    expect(button.getAttribute("aria-describedby")).toBeNull();
    expect(screen.queryByText("Telegram не підключено")).toBeNull();
  });

  it("стоїть біля рядка Telegram і зникає після підключення", () => {
    set(false);
    render(<TelegramRow hint="" />);
    expect(screen.getByRole("switch", { name: /не підключено/ })).toBeTruthy();
    set(true);
    expect(screen.queryByText(", не підключено")).toBeNull();
  });
});
