import { afterAll, beforeAll, expect, it } from "vitest";
import { getAnalyticsOverview } from "@/lib/server/analytics-overview";
import { getRequestResponseControl } from "@/lib/server/growth-request-responses";
import { removeResponse, saveResponse } from "@/lib/server/request-repo";
import { makeUser, useTestD1 } from "../helpers/d1";

const DAY = 86_400_000;
const NOW = 2_000_000_000_000;
let fixture: Awaited<ReturnType<typeof useTestD1>>;
beforeAll(async () => {
  fixture = await useTestD1();
  await makeUser(fixture.db, "control-owner", { accepted: false });
  await makeUser(fixture.db, "control-performer", { accepted: false });
  await makeUser(fixture.db, "demo-control-owner", { accepted: false });
  await makeUser(fixture.db, "team-control-owner", { accepted: false });
  await fixture.db.prepare("insert into managed_performers (user_id, tier, created_at) values ('team-control-owner', 2, ?)").bind(NOW).run();
});
afterAll(async () => { await fixture?.close(); });

it("reports surviving responses at the 24-hour boundary for open and closed organic requests", async () => {
  const created = NOW - 2 * DAY;
  const request = fixture.db.prepare("insert into requests (id, user_id, text, status, hidden_at, created_at) values (?, ?, '', ?, ?, ?)");
  await fixture.db.batch([
    request.bind("edge", "control-owner", "open", null, NOW - DAY),
    request.bind("late", "control-owner", "open", null, created),
    request.bind("withdrawn", "control-owner", "open", null, created),
    request.bind("resubmitted", "control-owner", "open", null, created),
    request.bind("edited", "control-owner", "open", null, created),
    request.bind("closed", "control-owner", "closed", null, created),
    request.bind("hidden", "control-owner", "open", NOW, created),
    request.bind("young", "control-owner", "open", null, NOW - DAY + 1),
    request.bind("demo", "demo-control-owner", "open", null, created),
    request.bind("managed", "team-control-owner", "open", null, created),
    request.bind("old", "control-owner", "open", null, NOW - 7 * DAY - 1),
    request.bind("future", "control-owner", "open", null, NOW + 1),
  ]);
  const response = fixture.db.prepare("insert into responses (id, request_id, performer_user_id, days, message, created_at) values (?, ?, 'control-performer', 1, '', ?)");
  await fixture.db.batch([
    response.bind("resp-edge", "edge", NOW),
    response.bind("resp-late", "late", created + DAY + 1),
    response.bind("resp-withdrawn", "withdrawn", created + DAY),
    response.bind("resp-before-resubmission", "resubmitted", created + DAY),
    response.bind("resp-edited", "edited", created + DAY),
    response.bind("resp-closed", "closed", created),
    response.bind("resp-hidden", "hidden", created),
    response.bind("resp-young", "young", NOW - DAY + 2),
  ]);
  await removeResponse("control-performer", "withdrawn");
  await removeResponse("control-performer", "resubmitted");
  await response.bind("resp-resubmitted", "resubmitted", created + DAY + 1).run();
  await saveResponse("control-performer", "edited", { price: 1200, days: 3, message: "" });
  expect(await getRequestResponseControl(7, NOW)).toEqual({
    state: "ready",
    since: NOW - 7 * DAY,
    until: NOW,
    data: { created: 7, eligible: 6, answeredWithinDay: 3, recent: 1, recentAnswered: 1 },
  });
});

it("keeps a failed database separate from the other report and an empty collection", async () => {
  const holder = globalThis as { __TEST_D1?: D1Database; __TEST_TELEMETRY_D1?: D1Database };
  const offline = { prepare: () => { throw new Error("offline"); } } as unknown as D1Database;
  const emptyAt = NOW + 30 * DAY;
  const range = { since: emptyAt - 7 * DAY, until: emptyAt };

  try {
    holder.__TEST_TELEMETRY_D1 = offline;
    const telemetryOffline = await getAnalyticsOverview(7, emptyAt);
    expect(telemetryOffline.firstVisit).toEqual({ state: "failed" });
    expect(telemetryOffline.requestControl).toEqual({
      ...range, state: "ready", data: { created: 0, eligible: 0, answeredWithinDay: 0, recent: 0, recentAnswered: 0 },
    });

    holder.__TEST_D1 = offline;
    holder.__TEST_TELEMETRY_D1 = fixture.telemetry;
    const primaryOffline = await getAnalyticsOverview(7, emptyAt);
    expect(primaryOffline.firstVisit).toMatchObject({ state: "ready", data: { ...range, speed: [] } });
    expect(primaryOffline.requestControl).toEqual({ ...range, state: "failed" });
  } finally {
    holder.__TEST_D1 = fixture.db;
    holder.__TEST_TELEMETRY_D1 = fixture.telemetry;
  }
});
