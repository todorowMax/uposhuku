import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AdminUsersList } from "@/components/admin/users/admin-users-list";
import { fetchAdminUsers, moderateAdminProfile } from "@/lib/admin/users-client";
import type { AdminUsersTypes } from "@/lib/admin/users.types";

vi.mock("@/lib/admin/users-client", () => ({ fetchAdminUsers: vi.fn(), moderateAdminProfile: vi.fn() }));

const registeredAt = Date.parse("2026-12-01T10:00:00Z");
const first: AdminUsersTypes.Page = {
  items: [{ id: "local-admin-user-1", name: "Олена", published: true, hidden: false, hiddenReason: null, registeredAt }],
  next: "next-cursor",
};
const next: AdminUsersTypes.Page = {
  items: [{ id: "local-admin-user-2", name: "Ірина", published: false, hidden: false, hiddenReason: null, registeredAt }],
  next: null,
};

beforeEach(() => {
  vi.mocked(fetchAdminUsers).mockReset();
  vi.stubGlobal("IntersectionObserver", undefined);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("таблиця акаунтів", () => {
  it("шукає й фільтрує через сервер, скидаючи список", async () => {
    vi.mocked(fetchAdminUsers).mockResolvedValue(next);
    render(<AdminUsersList initialPage={first} />);
    fireEvent.click(screen.getByRole("button", { name: "Приховані" }));
    await waitFor(() => expect(fetchAdminUsers).toHaveBeenCalledWith({ before: null, filter: "hidden", q: "" }));
    expect(await screen.findByRole("link", { name: "Ірина" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Олена" })).toBeNull();
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "ір" } });
    await waitFor(() => expect(fetchAdminUsers).toHaveBeenLastCalledWith({ before: null, filter: "hidden", q: "ір" }));
  });

  it("ховає профіль лише з причиною і показує приховані з кнопкою «Повернути»", async () => {
    vi.mocked(fetchAdminUsers).mockResolvedValue({ items: [{ ...first.items[0], hidden: true, hiddenReason: "тест" }], next: null });
    vi.mocked(moderateAdminProfile).mockResolvedValue(undefined);
    render(<AdminUsersList initialPage={first} />);
    fireEvent.click(screen.getByRole("button", { name: "Сховати" }));
    fireEvent.click(screen.getByRole("button", { name: "Сховати профіль" }));
    expect(moderateAdminProfile).not.toHaveBeenCalled();
    fireEvent.change(screen.getByRole("textbox", { name: /Причина/ }), { target: { value: "тест" } });
    fireEvent.click(screen.getByRole("button", { name: "Сховати профіль" }));
    await waitFor(() => expect(moderateAdminProfile).toHaveBeenCalledWith("local-admin-user-1", { action: "hide", reason: "тест" }));
    expect(await screen.findByRole("button", { name: "Повернути" })).toBeTruthy();
    expect(screen.getByText("Причина: тест")).toBeTruthy();
  });

  it("додає підпис і заголовки таблиці, дату та посилання на акаунт", () => {
    render(<AdminUsersList initialPage={first} />);
    const table = screen.getByRole("table", { name: "Акаунти користувачів" });
    expect(within(table).getAllByRole("columnheader").map((cell) => cell.textContent)).toEqual(["Акаунт", "Реєстрація", "Профіль", "Дії"]);
    const header = within(table).getByRole("rowheader", { name: "Олена" });
    expect(within(header).getByRole("link").getAttribute("href")).toBe("/admin/users/local-admin-user-1");
    expect(table.querySelector("time")?.dateTime).toBe("2026-12-01T10:00:00.000Z");
    expect(within(table).getByRole("cell", { name: "Опубліковано" })).toBeTruthy();
  });

  it("дозволяє повторити невдалу ручну підгрузку й переводить фокус до нового рядка", async () => {
    vi.mocked(fetchAdminUsers).mockRejectedValueOnce(new Error("network")).mockResolvedValueOnce(next);
    render(<AdminUsersList initialPage={first} />);
    const button = screen.getByRole("button", { name: "Показати ще" });
    fireEvent.click(button);
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("Не вдалося завантажити"));
    fireEvent.click(button);

    const rowLink = await screen.findByRole("link", { name: "Ірина" });
    await waitFor(() => expect(document.activeElement).toBe(rowLink));
    expect(screen.getByRole("cell", { name: "Не опубліковано" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Усі акаунти завантажено" }).getAttribute("aria-disabled")).toBe("true");
    expect(vi.mocked(fetchAdminUsers).mock.calls).toEqual([[{ before: "next-cursor", filter: "all", q: "" }], [{ before: "next-cursor", filter: "all", q: "" }]]);
  });

  it("підвантажує сторінку автоматично та залишає фокус там, де він був", async () => {
    let intersect = () => {};
    vi.stubGlobal("IntersectionObserver", class {
      constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
        intersect = () => callback([{ isIntersecting: true }]);
      }
      observe() {}
      disconnect() {}
    });
    vi.mocked(fetchAdminUsers).mockResolvedValue(next);

    render(<AdminUsersList initialPage={first} />);
    const firstLink = screen.getByRole("link", { name: "Олена" });
    firstLink.focus();
    await act(async () => { intersect(); });

    expect(screen.getByRole("link", { name: "Ірина" })).toBeTruthy();
    expect(document.activeElement).toBe(firstLink);
    expect(fetchAdminUsers).toHaveBeenCalledExactlyOnceWith({ before: "next-cursor", filter: "all", q: "" });
  });
});
