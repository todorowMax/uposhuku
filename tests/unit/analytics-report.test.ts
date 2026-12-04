import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { insertEvents, type EventRow } from "@/kit/telemetry/core";
import { buildAnalytics, fillDays, normalizePath, parsePeriod } from "@/lib/telemetry/analytics-report";
import { classifySource } from "@/lib/telemetry/traffic-source";
import { useTestD1 } from "../helpers/d1";

let ctx: Awaited<ReturnType<typeof useTestD1>>;
beforeAll(async () => {
  ctx = await useTestD1();
});
afterAll(async () => {
  await ctx.close();
});
beforeEach(async () => {
  await ctx.telemetry.prepare("delete from events").run();
});

const NOW = Date.UTC(2026, 11, 4, 12, 0, 0);
let counter = 0;
const row = (over: Partial<EventRow>): EventRow => ({
  id: `ev-${(counter += 1)}`,
  ts: NOW - 1000,
  name: "page_view",
  props: null,
  source: "client",
  userId: null,
  anonId: null,
  sessionId: "sess-a",
  path: "/",
  referrer: null,
  utmSource: null,
  utmMedium: null,
  utmCampaign: null,
  device: "mobile",
  browser: null,
  os: null,
  country: "UA",
  internal: false,
  ...over,
});

describe("classifySource", () => {
  it("UTM сильніша за реферер, домени розпізнаються", () => {
    expect(classifySource("threads", "google.com").channel).toBe("threads");
    expect(classifySource(null, "www.threads.com").channel).toBe("threads");
    expect(classifySource(null, "threads.net").channel).toBe("threads");
    expect(classifySource(null, "out.reddit.com").channel).toBe("reddit");
    expect(classifySource("Reddit", null).channel).toBe("reddit");
    expect(classifySource(null, "www.google.com").channel).toBe("search");
    expect(classifySource(null, "t.co").channel).toBe("x");
    expect(classifySource(null, "t.me").channel).toBe("telegram");
    expect(classifySource(null, null).channel).toBe("direct");
    expect(classifySource(null, "accounts.google.com").channel).toBe("direct");
    expect(classifySource(null, "example.org")).toEqual({ channel: "other", label: "example.org" });
  });

  it("схожі імена не плутаються з соцмережами", () => {
    expect(classifySource(null, "notreddit.example").channel).toBe("other");
    expect(classifySource(null, "bigoogle.com").channel).toBe("other");
  });
});

describe("normalizePath і дні", () => {
  it("ідентифікатори зливаються в шаблон, параметри відкидаються", () => {
    expect(normalizePath("/p/abc?x=1")).toBe("/p/[id]");
    expect(normalizePath("/zapyt/r_1")).toBe("/zapyt/[id]");
    expect(normalizePath("/poslugy/dyzain/kyiv")).toBe("/poslugy/[tag]/[city]");
    expect(normalizePath("/poslugy/dyzain")).toBe("/poslugy/[tag]");
    expect(normalizePath(null)).toBe("/");
    expect(normalizePath("/pro-servis/")).toBe("/pro-servis");
  });

  it("порожні дні заповнюються нулями, період за замовчуванням 7", () => {
    const filled = fillDays([], 7, NOW);
    expect(filled).toHaveLength(7);
    expect(filled.at(-1)?.day).toBe("2026-12-04");
    expect(parsePeriod("30")).toBe(30);
    expect(parsePeriod("999")).toBe(7);
  });
});

describe("buildAnalytics на справжній D1", () => {
  it("рахує перегляди, відвідувачів, джерела, соцмережі й дії; свої сесії й чужі дати не рахує", async () => {
    await insertEvents(ctx.telemetry, [
      // Threads: сесія з UTM, потім дія.
      row({ sessionId: "s-threads", anonId: "anon-1", utmSource: "threads", path: "/" }),
      row({ sessionId: "s-threads", anonId: "anon-1", path: "/p/abc" }),
      row({ sessionId: "s-threads", anonId: "anon-1", name: "composer_focused", path: "/" }),
      // Reddit: реферер лише на першій події, друга без нього.
      row({ sessionId: "s-reddit", referrer: "out.reddit.com", path: "/p/xyz" }),
      row({ sessionId: "s-reddit", path: "/" }),
      // Прямий.
      row({ sessionId: "s-direct", path: "/" }),
      // Серверна подія і своя сесія.
      row({ sessionId: "server", source: "server", name: "auth_completed", userId: "u1", path: "/api/x" }),
      row({ sessionId: "s-me", internal: true, path: "/admin" }),
      // Стара подія поза періодом.
      row({ sessionId: "s-old", ts: NOW - 40 * 86_400_000, utmSource: "threads" }),
    ]);
    const report = await buildAnalytics(ctx.telemetry, 7, NOW);

    expect(report.totals.views).toBe(5);
    expect(report.totals.sessions).toBe(3);
    expect(report.totals.visitors).toBe(3);
    expect(report.totals.actions).toBe(2);
    expect(report.daily.at(-1)).toMatchObject({ day: "2026-12-04", views: 5 });

    const channel = (name: string) => report.social.find((item) => item.channel === name);
    expect(channel("threads")).toMatchObject({ sessions: 1, visitors: 1, actions: { composer_focused: 1 } });
    expect(channel("reddit")?.sessions).toBe(1);
    expect(channel("direct")?.sessions).toBe(1);
    expect(report.referrers).toEqual([{ label: "out.reddit.com", sessions: 1 }]);
    expect(report.utm).toEqual([{ label: "threads", sessions: 1 }]);
    expect(report.pages.find((page) => page.path === "/p/[id]")?.views).toBe(2);
    expect(report.pages.find((page) => page.path === "/admin")).toBeUndefined();
    expect(report.events.map((event) => event.name)).toEqual(expect.arrayContaining(["composer_focused", "auth_completed"]));
    expect(report.events.find((event) => event.name === "auth_completed")?.server).toBe(true);
    expect(report.countries).toEqual([{ label: "UA", sessions: 3 }]);
    expect(report.customerFunnel[0]).toMatchObject({ event: "page_view", people: 3 });
  });

  it("порожня база дає нулі й повний ряд днів", async () => {
    const report = await buildAnalytics(ctx.telemetry, 30, NOW);
    expect(report.totals).toEqual({ views: 0, visitors: 0, sessions: 0, actions: 0 });
    expect(report.daily).toHaveLength(30);
    expect(report.sources).toEqual([]);
  });
});
