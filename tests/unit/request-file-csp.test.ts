// Заголовки відповіді з файлом запиту на шляху до клієнта: next.config.ts (діє в `next dev` і всередині OpenNext)
// і worker/index.ts. Обидва шари перекривають заголовки маршруту, тож тест самої функції маршруту цього не бачить.

import { unstable_getResponseFromNextConfig } from "next/experimental/testing/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// `cloudflare:workers` є лише в самому воркері.
vi.mock("cloudflare:workers", () => ({ DurableObject: class {} }));
vi.mock("@opennextjs/cloudflare", () => ({ initOpenNextCloudflareForDev: vi.fn() }));

import nextConfig from "@/next.config";
import { enforcedPolicy, securityHeaders } from "@/lib/security-headers";
import worker from "@/worker/index";
import openNext from "../helpers/open-next-worker";

const ORIGIN = "https://findlyfy.test";
const FILE_PATHS = ["/api/request-files/7", "/api/request-files/7?x=1", "/api/request-files/%37"];
const OTHER_PATHS = ["/", "/api/request-files", "/api/request-files/7/more", "/api/uploads/photos/u/a.png", "/api/conversations/c1/attachments/a1", "/zapyt/req_1"];

const viaNextConfig = async (path: string): Promise<Headers> => (await unstable_getResponseFromNextConfig({ url: `${ORIGIN}${path}`, nextConfig })).headers;

const viaWorker = async (path: string): Promise<Headers> => {
  const env = {} as CloudflareEnv;
  const request = new Request(`${ORIGIN}${path}`) as Parameters<typeof worker.fetch>[0];
  return (await worker.fetch(request, env, {} as ExecutionContext)).headers;
};

/** Те, що маємо віддати разом із файлом: жодного виконання й підвантаження, і всі директиви, що діють на всьому сайті. */
const expectSandboxed = (csp: string | null) => {
  const directives = (csp ?? "").split("; ");
  // `sandbox` без жодного `allow-*`.
  expect(directives).toEqual(expect.arrayContaining(["default-src 'none'", "sandbox", "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'"]));
};

beforeEach(() => {
  // Так відповідає OpenNext: CSP у відповіді вже може бути чужа, останнє слово за воркером.
  vi.spyOn(openNext, "fetch").mockImplementation(async () => new Response("bytes", { headers: { "content-security-policy": enforcedPolicy(), "content-type": "image/png" } }));
});

describe.each([
  ["next.config.ts", viaNextConfig],
  ["worker/index.ts", viaWorker],
])("%s", (_layer, headersFor) => {
  it.each(FILE_PATHS)("файл запиту %s іде з sandbox-CSP, інші захисні заголовки на місці", async (path) => {
    const headers = await headersFor(path);
    expectSandboxed(headers.get("content-security-policy"));
    for (const name of ["X-Content-Type-Options", "Referrer-Policy", "X-Frame-Options"] as const) expect(headers.get(name)).toBe(securityHeaders()[name]);
    expect(headers.get("content-security-policy-report-only")).toContain("script-src");
  });

  it.each(OTHER_PATHS)("%s лишається з загальною політикою", async (path) => {
    const headers = await headersFor(path);
    expect(headers.get("content-security-policy")).toBe(enforcedPolicy());
    expect(headers.get("x-frame-options")).toBe("DENY");
  });
});
