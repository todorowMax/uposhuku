import { beforeEach, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({
  admin: null as { id: string } | null, limited: false,
  create: vi.fn(), resolve: vi.fn(), revoke: vi.fn(), session: vi.fn(), log: vi.fn(),
}));
vi.mock("@/lib/server/admin", () => ({ getAdmin: async () => state.admin }));
vi.mock("@/lib/server/auth", () => ({ getSessionUser: state.session, AuthError: class AuthError extends Error {} }));
vi.mock("@/lib/server/rate-limit", () => ({ rateLimited: async () => state.limited ? new Response(null, { status: 429 }) : null }));
vi.mock("@/lib/telemetry/log", () => ({ logServerError: state.log }));
vi.mock("@/lib/server/request-draft-link-repo", () => ({
  draftLinkStorageFailure: () => { throw new Error("Request draft link storage failed"); },
  createRequestDraftLink: state.create, resolveRequestDraftLink: state.resolve, revokeRequestDraftLink: state.revoke,
}));
vi.mock("@/lib/server/env", () => ({ siteUrl: () => "https://findlyfy.test" }));

import { POST as create } from "@/app/api/admin/request-draft-links/route";
import { DELETE as revoke } from "@/app/api/admin/request-draft-links/[id]/route";
import { POST as resolve, GET as resolveGet } from "@/app/api/request-draft-links/resolve/route";

const token = "Z".repeat(32);
const input = { text: "Потрібен майстер", tagIds: [], budget: null, deadline: null, deadlineDate: null, cityId: null };
const request = (body: string, origin = "https://findlyfy.test") => new Request("https://findlyfy.test/api/request-draft-links/resolve", {
  method: "POST", headers: { origin, "content-type": "application/json" }, body,
});
const privateHeaders = (response: Response) => {
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(response.headers.get("x-robots-tag")).toBe("noindex, nofollow");
};
beforeEach(() => {
  vi.clearAllMocks(); state.admin = null; state.limited = false;
  state.create.mockResolvedValue({ id: "rdl_1234567890abcdef", token, expiresAt: 123 });
  state.resolve.mockResolvedValue(null); state.revoke.mockResolvedValue(true);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

it("crawler GET cannot resolve or consume a capability and still receives private headers", () => {
  const response = resolveGet(); privateHeaders(response);
  expect(response.status).toBe(405); expect(response.headers.get("allow")).toBe("POST");
  expect(state.resolve).not.toHaveBeenCalled(); expect(state.session).not.toHaveBeenCalled();
});

it("admin create/revoke require existing admin gate; success returns fragment without text", async () => {
  const denied = await create(request(JSON.stringify(input))); privateHeaders(denied);
  expect(denied.status).toBe(404); expect(state.create).not.toHaveBeenCalled();
  const context = { params: Promise.resolve({ id: "rdl_1234567890abcdef" }) };
  expect((await revoke(request(""), context)).status).toBe(404);
  state.admin = { id: "admin" };
  const response = await create(request(JSON.stringify(input))); privateHeaders(response);
  expect(response.status).toBe(201);
  expect(await response.json()).toEqual({ id: "rdl_1234567890abcdef", url: `https://findlyfy.test/draft-request#${token}`, expiresAt: 123 });
  expect(state.create).toHaveBeenCalledWith({ draft: input, adminId: "admin" }, expect.any(Number));
  const deleted = await revoke(request(""), context); privateHeaders(deleted); expect(deleted.status).toBe(204);
});

it("resolve needs no session, does not expose identity, and errors never echo token", async () => {
  const missing = await resolve(request(JSON.stringify({ token }))); privateHeaders(missing);
  expect(missing.status).toBe(404); expect(await missing.text()).not.toContain(token);
  expect(state.session).not.toHaveBeenCalled(); expect(state.create).not.toHaveBeenCalled(); expect(state.revoke).not.toHaveBeenCalled();
  const snapshot = { draft: { text: "Тест", files: [], channelOptIn: false }, sourceId: "rdl_1234567890abcdef", expiresAt: 123 };
  state.resolve.mockResolvedValue(snapshot);
  const found = await resolve(request(JSON.stringify({ token }))); privateHeaders(found);
  expect(await found.json()).toEqual(snapshot);
});

it("bounded streamed bytes, malformed JSON, unknown properties and cross-origin fail before lookup", async () => {
  for (const [body, origin, status] of [
    ["{", "https://findlyfy.test", 400],
    [JSON.stringify({ token, authorId: "invented" }), "https://findlyfy.test", 400],
    [JSON.stringify({ token: "bad" }), "https://findlyfy.test", 400],
    [JSON.stringify({ token }), "https://evil.test", 403],
    [" ".repeat(1025), "https://findlyfy.test", 413],
  ] as const) {
    const response = await resolve(request(body, origin)); privateHeaders(response); expect(response.status).toBe(status);
    expect(await response.text()).not.toContain(token);
  }
  expect(state.resolve).not.toHaveBeenCalled();
  state.admin = { id: "admin" };
  const large = await create(request(" ".repeat(32769))); privateHeaders(large); expect(large.status).toBe(413);
  const origin = await create(request(JSON.stringify(input), "https://evil.test")); privateHeaders(origin); expect(origin.status).toBe(403);
  expect(state.create).not.toHaveBeenCalled();
});

it("rate and unexpected failure retain privacy headers; unexpected log has fixed path only", async () => {
  state.limited = true;
  const limited = await resolve(request(JSON.stringify({ token }))); privateHeaders(limited); expect(limited.status).toBe(429);
  state.limited = false; state.resolve.mockRejectedValue(new Error(`Drizzle insert bound source-private-sentinel ${token}`));
  const failed = await resolve(request(JSON.stringify({ token }))); privateHeaders(failed); expect(failed.status).toBe(500);
  expect(await failed.text()).not.toContain(token);
  expect(JSON.stringify(state.log.mock.calls)).not.toContain(token);
  expect(state.log.mock.calls[0][0].message).toBe("Request draft link storage failed");
  expect(state.log.mock.calls[0][0].cause).toBeUndefined();
});

it("Drizzle-like create errors cannot send source text, token, or hash into shared logs", async () => {
  state.admin = { id: "admin" };
  const marker = `source-private-sentinel ${token} ${"a".repeat(64)}`;
  state.create.mockRejectedValue(new Error(`Failed query insert bound ${marker}`, { cause: new Error(marker) }));
  const response = await create(request(JSON.stringify({ ...input, text: marker })));
  privateHeaders(response); expect(response.status).toBe(500);
  expect(await response.text()).not.toContain(marker);
  for (const [error] of state.log.mock.calls) {
    expect(error.message).toBe("Request draft link storage failed");
    expect(error.stack).not.toContain(marker); expect(error.cause).toBeUndefined();
  }
  for (const [error] of vi.mocked(console.error).mock.calls) expect(String(error)).not.toContain(marker);
});
