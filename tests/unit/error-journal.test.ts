import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DAY } from "@/kit/telemetry/core/limits";
import { parseErrorFilters } from "@/lib/telemetry/error-filters";
import { listErrorGroups, readErrorGroup } from "@/lib/telemetry/error-journal";
import { useTestD1 } from "../helpers/d1";

const NOW = Date.UTC(2026, 11, 2);
const BROWSER_GROUP = "0011223344556677";
const WORKER_GROUP = "1122334455667788";
const PAYMENT_GROUP = "2233445566778899";

describe("admin error journal", () => {
  let test: Awaited<ReturnType<typeof useTestD1>>;

  beforeAll(async () => {
    test = await useTestD1();
    const db = test.telemetry;
    const insertGroup = db.prepare(`
      INSERT INTO log_issues (fingerprint, event, message, level, first_seen, last_seen, count, status)
      VALUES (?, 'test_event', '', ?, ?, ?, 55, ?)`);
    const insertLog = db.prepare(`
      INSERT INTO logs (id, fingerprint, level, source, event, created_at, message, detail, route, user_id)
      VALUES (?, ?, ?, ?, 'test_event', ?, ?, ?, ?, 'private-user-id')`);
    await db.batch([
      insertGroup.bind(BROWSER_GROUP, "error", NOW - DAY * 8, NOW, "open"),
      insertGroup.bind(WORKER_GROUP, "warn", NOW - 1, NOW - 1, "ignored"),
      insertLog.bind("a", BROWSER_GROUP, "error", "client", NOW, "bad input name@example.com", JSON.stringify({
        stack: "at https://findlyfy.com/app.js?token=hidden\nBearer secret-token",
        hidden: "arbitrary private content",
      }), "/api/report?token=secret"),
      insertLog.bind("b", BROWSER_GROUP, "error", "client", NOW - 1, "older", '{"stack":', null),
      insertLog.bind("c", BROWSER_GROUP, "error", "client", NOW - 8 * DAY, "outside window", null, null),
      insertLog.bind("d", BROWSER_GROUP, "info", "client", NOW, "information only", null, null),
      insertLog.bind("e", WORKER_GROUP, "warn", "worker", NOW - 1, "worker warning", null, null),
      insertGroup.bind(PAYMENT_GROUP, "error", NOW, NOW, "open"),
      db.prepare(`INSERT INTO logs (id, fingerprint, level, source, event, created_at, message, detail, user_id)
        VALUES (?, ?, 'error', ?, 'placement_invoice_failed', ?, 'payment failed', ?, ?)`)
        .bind("payment", PAYMENT_GROUP, "server", NOW, JSON.stringify({ operationId: "pin_12345678", secret: "not-for-display" }), "test-user"),
      db.prepare(`INSERT INTO logs (id, fingerprint, level, source, event, created_at, message, detail, user_id)
        VALUES (?, ?, 'error', ?, 'placement_invoice_failed', ?, 'forged', ?, ?)`)
        .bind("forged", PAYMENT_GROUP, "client", NOW - 1, JSON.stringify({ operationId: "pin_00000000" }), "another-user"),
    ]);
  }, 20_000);

  afterAll(async () => {
    await test?.close();
  });

  it("counts occurrences inside the window and sorts by the last matching event", async () => {
    const result = await listErrorGroups(parseErrorFilters({}), NOW);
    expect(result).toMatchObject({
      state: "ready",
      data: { groups: [
        { fingerprint: BROWSER_GROUP, occurrences: 2, message: "bad input [пошта]" },
        { fingerprint: PAYMENT_GROUP, occurrences: 2 },
        { fingerprint: WORKER_GROUP, occurrences: 1 },
      ] },
    });
  });

  it("combines the source, level and status filters", async () => {
    const filters = parseErrorFilters({ source: "worker", level: "warn", status: "ignored" });
    const result = await listErrorGroups(filters, NOW);
    expect(result).toMatchObject({ state: "ready", data: { groups: [{ fingerprint: WORKER_GROUP }] } });
    expect(await listErrorGroups({ ...filters, status: "open" }, NOW))
      .toEqual({ state: "ready", data: { groups: [], truncated: false } });
  });

  it("returns recent samples with only the sanitized stack and diagnostic fields", async () => {
    const result = await readErrorGroup(BROWSER_GROUP, parseErrorFilters({}), NOW);
    expect(result).toMatchObject({
      state: "ready",
      data: {
        group: { occurrences: 2 },
        samples: [
          { route: "/api/report", message: "bad input [пошта]", stack: "at https://findlyfy.com/app.js\nBearer [приховано]" },
          { message: "older", stack: null },
        ],
      },
    });
    expect(JSON.stringify(result)).not.toMatch(/arbitrary private content|hidden|secret-token|private-user-id|name@example\.com/);
  });

  it("exposes a safe payment correlation only for trusted server events", async () => {
    const result = await readErrorGroup(PAYMENT_GROUP, parseErrorFilters({}), NOW);
    expect(result).toMatchObject({ state: "ready", data: { samples: [
      { paymentUserId: "test-user", paymentOperationId: "pin_12345678" },
      { paymentUserId: null, paymentOperationId: null },
    ] } });
    expect(JSON.stringify(result)).not.toContain("not-for-display");
  });

  it("correlates an escrow failure without exposing provider details", async () => {
    const fingerprint = "3344556677889900";
    await test.telemetry.batch([
      test.telemetry.prepare(`INSERT INTO log_issues (fingerprint, event, message, level, first_seen, last_seen, count, status)
        VALUES (?, 'escrow_sync_failed', '', 'error', ?, ?, 1, 'open')`).bind(fingerprint, NOW, NOW),
      test.telemetry.prepare(`INSERT INTO logs (id, fingerprint, level, source, event, created_at, message, detail, user_id)
        VALUES ('escrow', ?, 'error', 'server', 'escrow_sync_failed', ?, 'unavailable', ?, 'test-user')`)
        .bind(fingerprint, NOW, JSON.stringify({ operationId: "deal_test", private: "secret-provider-detail" })),
    ]);
    const result = await readErrorGroup(fingerprint, parseErrorFilters({}), NOW);
    expect(result).toMatchObject({ state: "ready", data: { samples: [{ paymentUserId: "test-user", paymentOperationId: "deal_test" }] } });
    expect(JSON.stringify(result)).not.toContain("secret-provider-detail");
  });
});
