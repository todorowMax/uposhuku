import { afterEach, describe, expect, it, vi } from "vitest";
import recovery from "@/worker/recovery";

const origin = "https://findlyfy.com";
const navigate = { Accept: "text/html,application/xhtml+xml,*/*;q=0.8" };
const originUnavailable = () => new Response("worker unavailable", { status: 503, headers: { "cf-ray": "origin-ray" } });

afterEach(() => vi.unstubAllGlobals());

describe("recovery Worker", () => {
  it.each(["/", "/draft-request?from=map", "/api/auth/google/callback?code=example"])(
    "serves recovery for document navigation to %s on a 503",
    async (path) => {
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue(originUnavailable()));

      const response = await recovery.fetch(new Request(origin + path, { headers: navigate }));
      const page = await response.text();

      expect(response.status).toBe(503);
      expect(response.headers.get("Content-Type")).toContain("text/html");
      expect(response.headers.get("Cache-Control")).toBe("no-store");
      expect(response.headers.get("X-Robots-Tag")).toBe("noindex");
      expect(response.headers.get("Retry-After")).toBe("5");
      expect(response.headers.get("X-Findlyfy-Upstream-Ray")).toBe("origin-ray");
      expect(page).toContain('<html lang="uk">');
      expect(page).toContain('href="/"');
      expect(page).toContain('method="post" action="/vidnovlennia/cache"');
      expect(page).not.toContain("code=example");
    },
  );

  it("uses recovery on a rejected upstream fetch without replaying the navigation", async () => {
    const error = new Error("upstream unavailable");
    const upstream = vi.fn().mockRejectedValue(error);
    vi.stubGlobal("fetch", upstream);

    const request = new Request(origin + "/draft-request", {
      headers: { ...navigate, "Sec-Fetch-Mode": "navigate", "Sec-Fetch-Dest": "document" },
    });
    expect((await recovery.fetch(request)).status).toBe(503);
    expect(upstream).toHaveBeenCalledExactlyOnceWith(request, { redirect: "manual" });

    const post = new Request(origin + "/draft-request", { method: "POST", headers: navigate, body: "payload" });
    await expect(recovery.fetch(post)).rejects.toBe(error);
    expect(upstream.mock.calls).toHaveLength(2);
  });

  it("passes the original OAuth request and redirect response through intact", async () => {
    const response = new Response(null, {
      status: 302,
      headers: {
        Location: "/draft-request",
        "Set-Cookie": "example=test; Path=/; HttpOnly",
      },
    });
    const upstream = vi.fn().mockResolvedValue(response);
    vi.stubGlobal("fetch", upstream);
    const request = new Request(origin + "/api/auth/google/callback?code=example&state=state", {
      headers: { ...navigate, Cookie: "example=state" },
    });

    expect(await recovery.fetch(request)).toBe(response);
    expect(upstream).toHaveBeenCalledExactlyOnceWith(request, { redirect: "manual" });
  });

  it.each([200, 400, 500])("leaves upstream status %i alone", async (status) => {
    const response = new Response("origin response", { status });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response));
    const request = new Request(origin + "/api/auth/google/callback", { headers: navigate });

    expect(await recovery.fetch(request)).toBe(response);
  });

  it.each([
    ["/api/auth/google/callback", "GET", { Accept: "application/json" }],
    ["/draft-request", "GET", { Accept: "text/html;q=0" }],
    ["/draft-request", "GET", { ...navigate, "Sec-Fetch-Mode": "cors" }],
    ["/draft-request", "GET", { ...navigate, "Sec-Fetch-Dest": "iframe" }],
    ["/draft-request", "GET", { ...navigate, "Sec-Purpose": "prefetch;prerender" }],
    ["/draft-request", "GET", { ...navigate, RSC: "1" }],
    ["/draft-request", "GET", { ...navigate, "Next-Router-Prefetch": "1" }],
    ["/draft-request?_rsc=abc", "GET", navigate],
    ["/draft-request", "POST", navigate],
    ["/draft-request-copy", "GET", navigate],
    ["/api/auth/google/callback/extra", "GET", navigate],
    ["/vidnovlennia/cache-other", "GET", navigate],
  ] satisfies [string, string, HeadersInit][])("keeps the upstream response for %s %s %j", async (path, method, headers) => {
    const response = originUnavailable();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response));

    expect(await recovery.fetch(new Request(origin + path, { method, headers }))).toBe(response);
  });

  it("serves the recovery page directly with HEAD support", async () => {
    const upstream = vi.fn();
    vi.stubGlobal("fetch", upstream);

    const response = await recovery.fetch(new Request(origin + "/vidnovlennia"));
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("X-Robots-Tag")).toBe("noindex");
    expect(await response.text()).toContain("Очистити кеш і відкрити карту");

    const head = await recovery.fetch(new Request(origin + "/vidnovlennia", { method: "HEAD" }));
    expect(head.status).toBe(200);
    expect(await head.text()).toBe("");
    expect(upstream).not.toHaveBeenCalled();
  });

  it("redirects a same-origin POST to the map and clears only the HTTP cache", async () => {
    const response = await recovery.fetch(
      new Request(origin + "/vidnovlennia/cache", { method: "POST", headers: { Origin: origin } }),
    );

    expect(response.status).toBe(303);
    expect(response.headers.get("Location")).toBe("/");
    expect(response.headers.get("Clear-Site-Data")).toBe('"cache"');
    expect(response.headers.get("Set-Cookie")).toBeNull();
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });

  it.each([
    ["GET", origin, 405],
    ["HEAD", origin, 405],
    ["POST", "", 403],
    ["POST", "null", 403],
    ["POST", "https://dev.findlyfy.com", 403],
  ])("rejects cache action %s from %s with status %i", async (method, sender, status) => {
    const headers = sender ? { Origin: sender } : undefined;
    const response = await recovery.fetch(new Request(origin + "/vidnovlennia/cache", { method, headers }));

    expect(response.status).toBe(status);
    expect(response.headers.get("Clear-Site-Data")).toBeNull();
    expect(response.headers.get("Location")).toBeNull();
  });
});
