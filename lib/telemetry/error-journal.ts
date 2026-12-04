import { DAY } from "@/kit/telemetry/core/limits";
import type { ErrorFiltersTypes } from "./error-filters";
import { telemetryConfig } from "./server";

export const ERROR_GROUP_LIMIT = 100;
export const ERROR_SAMPLE_LIMIT = 10;

// Only server-owned payment events may expose account and local operation correlation.
const PAYMENT_EVENTS = [
  "placement_invoice_failed", "placement_invoice_check_failed", "placement_invoice_status_conflict", "placement_paid_notification_failed",
  "fee_invoice_failed", "fee_invoice_check_failed", "fee_invoice_close_failed", "fee_invoice_gone",
  "fee_invoice_persist_failed", "fee_partial_reversal", "fee_reconcile_failed", "fee_webhook_failed", "fee_accrual_failed",
  "deal_invoice_failed", "deal_invoice_check_failed", "deal_receiver_check_failed", "deal_payment_config_unavailable",
  "deal_payment_request_failed", "deal_webhook_failed", "deal_money_anomaly", "deal_money_call_failed",
  "deal_money_status_failed", "deal_sweep_reconcile_failed", "deal_sweep_failed",
  "crypto_proof_failed", "wallet_payment_failed", "escrow_sync_failed", "escrow_terms_failed", "escrow_details_failed",
  "escrow_resolution_failed", "escrow_sweep_failed", "direct_payment_claim_failed", "direct_payment_receipt_failed", "direct_payment_requisites_failed",
].map((event) => `'${event}'`).join(", ");

type ErrorGroup = {
  fingerprint: string;
  event: string;
  level: string;
  source: string;
  message: string;
  status: string;
  lastSeen: number;
  occurrences: number;
};

type ErrorSample = {
  id: string;
  createdAt: number;
  route: string | null;
  message: string;
  stack: string | null;
  release: string | null;
  paymentUserId: string | null;
  paymentOperationId: string | null;
};

type JournalResult<T> = { state: "ready"; data: T } | { state: "unavailable" } | { state: "failed" };

const readJournal = async <T>(query: (db: D1Database) => Promise<T>): Promise<JournalResult<T>> => {
  const db = telemetryConfig.db();
  if (!db) return { state: "unavailable" };

  try {
    return { state: "ready", data: await query(db) };
  } catch {
    return { state: "failed" };
  }
};

const matches = (filters: ErrorFiltersTypes.Value, now: number) => {
  const where = ["l.created_at >= ?", "l.created_at <= ?", "l.level IN ('error', 'warn')"];
  const values: (number | string)[] = [now - Number(filters.period) * DAY, now];
  for (const [value, column] of [[filters.source, "l.source"], [filters.level, "l.level"], [filters.status, "i.status"]]) {
    if (value === "all") continue;
    where.push(`${column} = ?`);
    values.push(value);
  }
  return { where: where.join(" AND "), values };
};

// Redact before rendering or passing data to a client component.
const redact = (value: string) => value
  .replace(/(?:\?|%3f|#|%23)[^\s`"'<>)]*/gi, "")
  .replace(/(?:https?:\/\/)[^\s/@]+@/gi, "https://[приховано]@")
  .replace(/[\w.+%-]+(?:@|%40)[\w.-]+\.[a-z]{2,}/gi, "[пошта]")
  .replace(/\bBearer\s+[^\s,;"')]+/gi, "Bearer [приховано]")
  .replace(/\b\d{6,}:[\w-]{25,}\b/g, "[приховано]")
  .replace(/\b(password|secret|token|api[_-]?key|authorization|cookie|session[_-]?id)["']?\s*[:=]\s*(?:"[^"]*"|'[^']*'|[^\s,;)}]+)/gi,
    "$1=[приховано]")
  .replace(/\b[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}\b/gi, "[ідентифікатор]")
  .replace(/\b[\w-]{32,}\b/g, "[приховано]");

const redactGroup = (group: ErrorGroup): ErrorGroup => ({
  ...group,
  event: redact(group.event),
  message: redact(group.message),
});

const redactSample = (sample: ErrorSample): ErrorSample => ({
  ...sample,
  paymentUserId: sample.paymentUserId && /^[a-z0-9_-]{1,128}$/i.test(sample.paymentUserId) ? sample.paymentUserId : null,
  paymentOperationId: sample.paymentOperationId && /^[a-z0-9_-]{1,128}$/i.test(sample.paymentOperationId) ? sample.paymentOperationId : null,
  route: sample.route && redact(sample.route),
  release: sample.release && /^[\da-f]{7,40}$/i.test(sample.release) ? sample.release : null,
  message: redact(sample.message),
  stack: sample.stack && redact(sample.stack),
});

const recentGroups = (where: string) => `
  WITH matched AS (
    SELECT l.fingerprint, l.event, l.level, l.source, l.message, i.status,
      l.created_at AS lastSeen,
      COUNT(*) OVER (PARTITION BY l.fingerprint) AS occurrences,
      ROW_NUMBER() OVER (PARTITION BY l.fingerprint ORDER BY l.created_at DESC, l.id DESC) AS position
    FROM logs l JOIN log_issues i ON i.fingerprint = l.fingerprint
    WHERE ${where}
  )
  SELECT fingerprint, event, level, source, message, status, lastSeen, occurrences
  FROM matched WHERE position = 1
  ORDER BY lastSeen DESC, fingerprint`;

export const listErrorGroups = (filters: ErrorFiltersTypes.Value, now = Date.now()) => readJournal(async (db) => {
  const { where, values } = matches(filters, now);
  const { results } = await db.prepare(`${recentGroups(where)} LIMIT ?`).bind(...values, ERROR_GROUP_LIMIT + 1).all<ErrorGroup>();
  return { groups: results.slice(0, ERROR_GROUP_LIMIT).map(redactGroup), truncated: results.length > ERROR_GROUP_LIMIT };
});

export const readErrorGroup = (fingerprint: string, filters: ErrorFiltersTypes.Value, now = Date.now()) => readJournal(async (db) => {
  const { where, values } = matches(filters, now);
  const groupWhere = `${where} AND l.fingerprint = ?`;
  const [groups, samples] = await db.batch([
    db.prepare(recentGroups(groupWhere)).bind(...values, fingerprint),
    db.prepare(`
      SELECT l.id, l.created_at AS createdAt, l.route, l.message, l.release,
        CASE WHEN l.source = 'server' AND l.event IN (${PAYMENT_EVENTS}) THEN l.user_id END AS paymentUserId,
        CASE WHEN l.source = 'server' AND l.event IN (${PAYMENT_EVENTS}) AND json_valid(l.detail) THEN json_extract(l.detail, '$.operationId') END AS paymentOperationId,
        CASE WHEN json_valid(l.detail) THEN
          CASE WHEN json_type(l.detail, '$.stack') = 'text' THEN substr(json_extract(l.detail, '$.stack'), 1, 4000) END
        END AS stack
      FROM logs l JOIN log_issues i ON i.fingerprint = l.fingerprint
      WHERE ${groupWhere}
      ORDER BY l.created_at DESC, l.id DESC LIMIT ?`)
      .bind(...values, fingerprint, ERROR_SAMPLE_LIMIT),
  ]);
  const group = (groups.results as ErrorGroup[])[0];
  return group ? { group: redactGroup(group), samples: (samples.results as ErrorSample[]).map(redactSample) } : null;
});
