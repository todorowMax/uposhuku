import { afterAll, beforeAll, expect, it } from "vitest";
import { buildFirstVisitReport, getFirstVisitReport } from "@/lib/telemetry/first-visit-report";
import { useTestD1 } from "../helpers/d1";

const DAY = 86_400_000;
const NOW = 2_000_000_000_000;
let fixture: Awaited<ReturnType<typeof useTestD1>>;
beforeAll(async () => { fixture = await useTestD1(); });
afterAll(async () => { await fixture?.close(); });

type EventOptions = { ts?: number; path?: string; device?: string; release?: string | null; internal?: boolean; server?: boolean };

it("groups first home views, keeps only latest web vital samples, and counts ordered actions once per session", async () => {
  const insert = fixture.telemetry.prepare(`insert into events
    (id, ts, received_at, name, props, source, session_id, internal, device, release, path) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  let id = 0;
  const event = (session: string) => (name: string, props: Record<string, unknown>, options: EventOptions = {}) => insert.bind(
    `synthetic-${++id}`, options.ts ?? NOW - 1000, NOW, name, JSON.stringify(props), options.server ? "server" : "client",
    session, Number(options.internal ?? false), options.device ?? "mobile", options.release === undefined ? "1a2b3c4" : options.release, options.path ?? "/",
  );
  const view = (session: string, key: string, options?: EventOptions) =>
    event(session)("first_visit_opened", { view_id: key, view_kind: "navigation", view_seq: 0 }, options);
  const a = "view-00000001";
  const a2 = "view-00000002";
  const b = "view-00000003";
  const b2 = "view-00000009";
  const c = "view-00000004";
  const d = "view-00000005";
  const h = "view-00000006";
  const r = "view-00000007";
  const d1 = "view-00000008";
  await fixture.telemetry.batch([
    view("sa", a),
    event("sa")("map_fallback", { view_id: a, view_seq: 3, reason: "timeout" }),
    event("sa")("map_ready", { view_id: a, view_seq: 4, ms: 9999, view_ms: 2000 }),
    event("sa")("composer_ready", { view_id: a, view_seq: 1, ms: 500 }),
    event("sa")("web_vital", { view_id: a, view_seq: 6, metric: "CLS", measurement_id: "cls-1", value: 0.002 }),
    event("sa")("web_vital", { view_id: a, view_seq: 7, metric: "CLS", measurement_id: "cls-1", value: 0.015 }),
    event("sa")("web_vital", { view_id: a, view_seq: 8, metric: "CLS", measurement_id: "cls-1", value: 0.015 }),
    event("sa")("composer_input_started", { view_id: a, view_seq: 5 }),
    event("sa")("explicit_search_started", { view_id: a, view_seq: 9, search_attempt: 10 }),
    event("sa")("search_results_shown", { view_id: a, view_seq: 10, origin: "explicit", count: 1, has_tags: true, action_ms: 220, search_attempt: 10 }),
    event("sa")("results_list_opened", { view_id: a, view_seq: 11 }),
    event("sa")("performer_profile_opened", { view_id: a, view_seq: 12, profile_source: "list" }),
    event("sa")("request_submit_clicked", { view_id: a, view_seq: 13 }),
    event("sa")("request_publish_confirmed", { view_id: a, view_seq: 14 }),
    event("sa")("explicit_search_started", { view_id: a, view_seq: 15, search_attempt: 20 }),
    view("sa", a2, { ts: NOW - 500 }),
    event("sa")("composer_ready", { view_id: a2, view_seq: 1, ms: 20 }, { ts: NOW - 400 }),
    view("sb", b),
    event("sb")("composer_ready", { view_id: b, view_seq: 1, ms: 900 }),
    event("sb")("search_results_shown", { view_id: b, view_seq: 2, origin: "input", count: 0, has_tags: false }),
    event("sb")("results_list_opened", { view_id: b, view_seq: 3 }),
    event("sb")("composer_input_started", { view_id: b, view_seq: 4 }),
    event("sb")("request_publish_confirmed", { view_id: b, view_seq: 5 }),
    event("sb")("request_submit_clicked", { view_id: b, view_seq: 6 }, { ts: NOW - 10 }),
    view("sb", b2, { ts: NOW - 900, path: "/draft-request" }),
    event("sb")("request_publish_confirmed", { view_id: b2, view_seq: 1 }, { ts: NOW - 800, path: "/draft-request" }),
    view("sc", c, { device: "desktop", release: null, path: "/draft-request" }),
    event("sc")("draft_link_applied", { draft_source_id: "rdl_0123456789abcdef" }, { ts: NOW - 990, path: "/draft-request" }),
    event("sc")("search_results_shown", { view_id: c, view_seq: 1, origin: "import", count: 2, has_tags: true }, { path: "/draft-request" }),
    event("sc")("performer_cta_clicked", { view_id: c, view_seq: 2 }, { path: "/draft-request" }),
    view("sd", d, { internal: true }),
    event("sd")("composer_input_started", { view_id: d, view_seq: 1 }, { internal: true }),
    view("sh", h, { device: "desktop", release: null }),
    event("sh")("request_published", { view_id: h, view_seq: 3 }, { server: true }),
    view("old", "view-too-old", { ts: NOW - 7 * DAY - 1 }),
    view("future", "view-future0", { ts: NOW + 1 }),
    view("se", r, { device: "desktop", release: null, ts: NOW - 900 }),
    event("se")("request_submit_clicked", { view_id: r, view_seq: 1 }, { ts: NOW - 850 }),
    event("se")("first_visit_opened", { view_id: d1, view_kind: "route", view_seq: 0 }, { ts: NOW - 800 }),
    event("se")("performers_ready", { view_id: d1, view_seq: 1, ms: 70 }, { ts: NOW - 750 }),
    event("se")("request_publish_confirmed", { view_id: d1, view_seq: 2 }, { ts: NOW - 740 }),
  ]);

  const report = await buildFirstVisitReport(fixture.telemetry, 7, NOW);
  expect(report).toMatchObject({ since: NOW - 7 * DAY, until: NOW });
  expect(report.actions).toEqual({
    entered: 5, inputOrFilter: 2, results: 1, opened: 1, listOpened: 1, profileOpened: 1,
    submits: 3, confirmed: 2, performerEntry: 1, draftImported: 1,
  });
  expect(report.searches).toEqual([{ origin: "explicit", hasTags: true, count: "some", sessions: 1, opened: 1 }]);
  expect(report.profileSources).toEqual({ list: 1, map: 0, other: 0 });
  const mobile = report.speed.find(({ device }) => device === "mobile");
  expect(mobile).toMatchObject({
    release: "1a2b3c4", visits: 2, lateMap: 1,
    signals: {
      composer_ready: { n: 2, p50: 500, p75: 900, p90: 900, missing: 0 },
      performers_ready: { n: 0, p50: null, p75: null, p90: null, missing: 2 },
      map_ready: { n: 1, p50: 2000, missing: 1 },
      CLS: { n: 1, p50: 0.015, missing: 1 },
      explicit_search: { n: 1, p50: 220, missing: 1, eligible: 2 },
    },
  });
  expect(report.speed.map(({ release, device, kind, visits }) => [release, device, kind, visits])).toHaveLength(3);
  expect(report.speed.find(({ kind }) => kind === "route")?.signals.performers_ready).toMatchObject({ p50: 70, n: 1, missing: 0 });
});

it("reports telemetry access failures without manufacturing zero-valued reports", async () => {
  const holder = globalThis as { __TEST_TELEMETRY_D1?: D1Database };
  const saved = holder.__TEST_TELEMETRY_D1;
  try {
    holder.__TEST_TELEMETRY_D1 = { prepare: () => { throw new Error("offline"); } } as unknown as D1Database;
    expect(await getFirstVisitReport(7, NOW)).toEqual({ state: "failed" });
    holder.__TEST_TELEMETRY_D1 = undefined;
    expect(await getFirstVisitReport(7, NOW)).toEqual({ state: "unavailable" });
  } finally {
    holder.__TEST_TELEMETRY_D1 = saved;
  }
});
