import { beforeEach, describe, expect, it, vi } from "vitest";
const stubs = vi.hoisted(() => ({ getAdmin: vi.fn(), getAdminIdentity: vi.fn(), redirect: vi.fn(), notFound: vi.fn() }));
vi.mock("@/lib/server/admin", () => ({ getAdmin: stubs.getAdmin, getAdminIdentity: stubs.getAdminIdentity }));
vi.mock("next/navigation", () => ({ redirect: stubs.redirect, notFound: stubs.notFound }));
import { requireAdminPage } from "@/lib/server/admin-page";
beforeEach(() => {
  vi.clearAllMocks();
  stubs.getAdmin.mockResolvedValue(null);
  stubs.getAdminIdentity.mockResolvedValue(null);
  stubs.redirect.mockImplementation(() => { throw new Error("redirect"); });
  stubs.notFound.mockImplementation(() => { throw new Error("not found"); });
});
describe("admin page access", () => {
  it("redirects an invited user to their factor setup before showing a protected page", async () => {
    stubs.getAdminIdentity.mockResolvedValue({ sessionId: "s" });
    await expect(requireAdminPage()).rejects.toThrow("redirect");
    expect(stubs.redirect).toHaveBeenCalledWith("/admin-verify");
    expect(stubs.notFound).not.toHaveBeenCalled();
  });
  it("hides admin pages from users without an invitation", async () => {
    await expect(requireAdminPage()).rejects.toThrow("not found");
    expect(stubs.redirect).not.toHaveBeenCalled();
  });
});
