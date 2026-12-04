import { beforeEach, expect, it, vi } from "vitest";
import { GET } from "@/app/api/admin/users/route";
import { getAdmin } from "@/lib/server/admin";
import { listAdminUsers } from "@/lib/server/admin-users";
import type { SessionUser } from "@/lib/auth/types";

vi.mock("@/lib/server/admin", () => ({ getAdmin: vi.fn() }));
vi.mock("@/lib/server/admin-users", () => ({ listAdminUsers: vi.fn() }));

const admin: SessionUser = { id: "authorized-admin", name: null, email: "admin@example.test", via: "google" };
const request = (search = "") => new Request(`https://admin.example.test/api/admin/users${search}`);

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(listAdminUsers).mockResolvedValue({ items: [], next: null });
});

it("приховує маршрут від запиту без прав адміністратора", async () => {
  vi.mocked(getAdmin).mockResolvedValue(null);
  const response = await GET(request("?before=invalid"));
  expect(response.status).toBe(404);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(listAdminUsers).not.toHaveBeenCalled();
});

it("відхиляє зламаний курсор до читання бази", async () => {
  vi.mocked(getAdmin).mockResolvedValue(admin);
  const response = await GET(request("?before=invalid"));
  expect(response.status).toBe(400);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(listAdminUsers).not.toHaveBeenCalled();
});

it("повертає наступну сторінку без кешування", async () => {
  vi.mocked(getAdmin).mockResolvedValue(admin);
  const response = await GET(request("?before=123%3Auser-old"));
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(await response.json()).toEqual({ items: [], next: null });
  expect(listAdminUsers).toHaveBeenCalledExactlyOnceWith({ at: 123, id: "user-old" }, { filter: "all", q: "" });
});
