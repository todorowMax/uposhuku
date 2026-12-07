import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildDraftControl, getDraftControl, getGrowthQueue } from "@/lib/server/growth-control";
import { makeUser, useTestD1 } from "../helpers/d1";

const DAY = 86_400_000;
const NOW = 2_000_000_000_000;
const SOURCE = "rdl_0123456789abcdef";
let fixture: Awaited<ReturnType<typeof useTestD1>>;

beforeAll(async () => {
  fixture = await useTestD1();
  await makeUser(fixture.db, "growth-owner", { accepted: false });
  await makeUser(fixture.db, "growth-performer", { accepted: false });
  await makeUser(fixture.db, "demo-growth-owner", { accepted: false });
});
afterAll(async () => { await fixture?.close(); });

describe("growth control", () => {
  it("deduplicates sessions, excludes internal and invalid IDs and bounds events and publications", async () => {
    const event = fixture.telemetry.prepare("insert into events (id, ts, received_at, name, props, source, session_id, internal) values (?, ?, ?, ?, ?, 'client', ?, ?)");
    const props = JSON.stringify({ draft_source_id: SOURCE });
    await fixture.telemetry.batch([
      event.bind("e1", NOW, NOW, "draft_link_loaded", props, "s1", 0),
      event.bind("e2", NOW, NOW, "draft_link_loaded", props, "s1", 0),
      event.bind("e3", NOW - 7 * DAY, NOW, "draft_link_applied", props, "s2", 0),
      event.bind("e4", NOW, NOW, "draft_link_loaded", props, "s3", 1),
      event.bind("e5", NOW + 1, NOW, "draft_link_loaded", props, "s4", 0),
      event.bind("e6", NOW, NOW, "draft_link_loaded", JSON.stringify({ draft_source_id: "rdl_bad" }), "s5", 0),
      event.bind("e7", NOW, NOW, "draft_link_loaded", JSON.stringify({ draft_source_id: "rdl_ffffffffffffffff" }), "s6", 0),
      event.bind("reason1", NOW, NOW, "draft_link_auth_failed", JSON.stringify({ draft_source_id: SOURCE, reason: "email_code" }), "s1", 0),
      event.bind("reason2", NOW, NOW, "draft_link_auth_failed", JSON.stringify({ draft_source_id: SOURCE, reason: "email_code" }), "s1", 0),
      event.bind("reason3", NOW, NOW, "draft_link_publish_failed", JSON.stringify({ draft_source_id: SOURCE, reason: "phone_required" }), "s2", 0),
      event.bind("reason4", NOW, NOW, "draft_link_publish_failed", JSON.stringify({ draft_source_id: SOURCE, reason: "arbitrary private text" }), "s3", 0),
      event.bind("reason5", NOW, NOW, "draft_link_auth_failed", JSON.stringify({ draft_source_id: SOURCE, reason: "phone_required" }), "s4", 0),
      event.bind("reason6", NOW, NOW, "draft_link_auth_failed", JSON.stringify({ draft_source_id: SOURCE, reason: "email_code" }), "s5", 1),
    ]);
    const request = fixture.db.prepare("insert into requests (id, user_id, text, created_at, draft_source_id) values (?, 'growth-owner', '', ?, ?)");
    await fixture.db.batch([request.bind("pub", NOW, SOURCE), request.bind("old-pub", NOW - 7 * DAY - 1, SOURCE), request.bind("no-consent", NOW, null)]);
    expect(await buildDraftControl(fixture.telemetry, 7, NOW)).toEqual([
      { sourceId: SOURCE, steps: { draft_link_loaded: 1, draft_link_applied: 1, draft_link_auth_failed: 2, draft_link_publish_failed: 2 }, reasons: { email_code: 1, phone_required: 1 }, publications: 1 },
      { sourceId: "rdl_ffffffffffffffff", steps: { draft_link_loaded: 1 }, reasons: {}, publications: 0 },
    ]);
    const holder = globalThis as { __TEST_TELEMETRY_D1?: D1Database };
    const saved = holder.__TEST_TELEMETRY_D1;
    holder.__TEST_TELEMETRY_D1 = undefined;
    try { expect(await getDraftControl(7, NOW)).toEqual({ state: "unavailable" }); }
    finally { holder.__TEST_TELEMETRY_D1 = saved; }
  });

  it("counts eligible 48-hour requests and distinguishes late and unselected responses", async () => {
    const insert = fixture.db.prepare("insert into requests (id, user_id, text, status, hidden_at, created_at) values (?, 'growth-owner', '', ?, ?, ?)");
    await fixture.db.batch([
      insert.bind("edge", "open", null, NOW - 2 * DAY),
      insert.bind("late", "open", null, NOW - 3 * DAY),
      insert.bind("marked", "open", null, NOW - 4 * DAY),
      insert.bind("young", "open", null, NOW - 2 * DAY + 1),
      insert.bind("period-edge", "open", null, NOW - 7 * DAY),
      insert.bind("old", "open", null, NOW - 7 * DAY - 1),
      insert.bind("closed", "closed", null, NOW - 3 * DAY),
      insert.bind("hidden", "open", NOW, NOW - 3 * DAY),
      fixture.db.prepare("insert into requests (id, user_id, text, created_at) values ('demo-request', 'demo-growth-owner', '', ?)").bind(NOW - 3 * DAY),
    ]);
    const response = fixture.db.prepare("insert into responses (id, request_id, performer_user_id, days, message, created_at, status) values (?, ?, 'growth-performer', 1, '', ?, ?)");
    await fixture.db.batch([response.bind("r-late", "late", NOW - DAY / 2, "new"), response.bind("r-marked", "marked", NOW - 3 * DAY, "shortlisted")]);
    const queue = await getGrowthQueue(7, NOW);
    expect(queue).toMatchObject({ total: 4, noResponses: 2, lateResponses: 1, noSelection: 1 });
    expect(queue.rows.map(({ id }) => id)).toEqual(["edge", "late", "period-edge"]);
    expect(queue.rows[1]).toMatchObject({ lateResponses: true, noSelection: true });
  });
});
