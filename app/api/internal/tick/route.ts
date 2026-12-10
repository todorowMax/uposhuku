// POST /api/internal/tick — фонові задачі, які викликає cron воркера (раз на 5 хвилин):
// звірка рахунків, запис належної комісії за фактом і нагадування про її строк, строк життя запитів (питання «Ще актуально?» і закриття без відповіді), пости запитів у Telegram-канал, видалення постів зі знятою галочкою, редагування закритих і повернення постів відновлених запитів, прибирання старого (сесії, коди, осиротілі фото чату).
// Захист: заголовок Authorization: Bearer <INTERNAL_TOKEN>, звіряється за сталий час.

import { and, lt } from "drizzle-orm";
import { authAttempts, notificationLog } from "@/db/schema";
import { isRetentionWindow } from "@/lib/account/deletion";
import { purgeExpiredRequisites } from "@/lib/server/account-retention";
import { runDealSweep } from "@/lib/server/deal-sweep";
import { getDb } from "@/lib/server/db";
import { bookPendingFees } from "@/lib/server/fee-booking";
import { reconcileFeeInvoices } from "@/lib/server/fee-reconcile";
import { runFeeReminders } from "@/lib/server/fee-reminders";
import { reconcilePlacementInvoices } from "@/lib/server/placement-reconcile";
import { runPayReminders } from "@/lib/server/pay-reminders";
import { pushGlobal } from "@/lib/server/realtime";
import { askRenewals, expireUnanswered } from "@/lib/server/request-lifetime";
import { pruneEmailCodes, pruneOrphanAttachments, pruneOrphanRequestFiles, pruneReleaseCodes, pruneSessions } from "@/lib/server/tick-cleanup";
import { readVar } from "@/lib/server/env";
import { pruneTelegram } from "@/lib/server/telegram-repo";
import { closeFinishedPosts, postDueRequests, removeOptedOutPosts, restoreReopenedPosts, syncEditedPosts } from "@/lib/telegram/channel";
import { logServer } from "@/lib/telemetry/log";
import { pruneRequestDraftLinks } from "@/lib/server/request-draft-link-repo";

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const ATTEMPTS_KEEP_MS = 2 * 60 * 60 * 1000;

const sameSecret = (given: string, expected: string): boolean => {
  const a = new TextEncoder().encode(given);
  const b = new TextEncoder().encode(expected);
  let diff = a.length ^ b.length;
  for (let index = 0; index < Math.max(a.length, b.length); index++) diff |= (a[index] ?? 0) ^ (b[index] ?? 0);
  return diff === 0;
};

export const POST = async (request: Request) => {
  const expected = readVar("INTERNAL_TOKEN");
  const given = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!expected || !sameSecret(given, expected)) return new Response(null, { status: 401 });
  const now = Date.now();
  const failed: string[] = [];
  // Кожен крок у своєму try/catch: збій одного не скасовує решту, а потрапляє в журнал і у відповідь.
  const step = async <T>(name: string, run: () => Promise<T>): Promise<T | null> => {
    try {
      return await run();
    } catch (error) {
      failed.push(name);
      logServer({ level: "error", event: "tick_step_failed", message: error instanceof Error ? error.message : String(error), detail: { step: name, stack: error instanceof Error ? error.stack : null } });
      return null;
    }
  };
  // Звірка грошей безпечної угоди йде першою: її не повинні зачепити збої Telegram чи прибирання.
  const sweep = await step("sweep", () => runDealSweep(now));
  // Рахунки комісії за фактом, про які вебхук не повідомив.
  const feeInvoices = await step("fee_reconcile", () => reconcileFeeInvoices(now));
  const placementInvoices = await step("placement_reconcile", () => reconcilePlacementInvoices(now));
  // Комісія за фактом: позначки, чий час на скасування минув, і записи, що не вдалися під час дії з угодою.
  const feeBooking = await step("book_fees", () => bookPendingFees(now));
  const payReminders = await step("pay_reminders", () => runPayReminders(now));
  // Строк оплати комісії: за 14 і 3 дні, того дня й через 7 днів. Після звірки й нарахувань, щоб суми були свіжі.
  const feeReminders = await step("fee_reminders", () => runFeeReminders(now));
  // Строк життя запитів: питання «Ще актуально?» через 14 днів, закриття без відповіді за 3 дні. Закриті тут пости каналу гасить крок `close` нижче.
  const renewalsAsked = await step("ask_renewals", () => askRenewals(now));
  const expired = await step("expire_requests", async () => {
    const closedCount = await expireUnanswered(now);
    if (closedCount > 0) pushGlobal({ t: "feed" });
    return closedCount;
  });
  const posted = await step("post", () => postDueRequests(now));
  const removal = await step("remove_posts", () => removeOptedOutPosts(now));
  const edited = await step("edit_posts", () => syncEditedPosts(now));
  const closed = await step("close", () => closeFinishedPosts(now));
  const reopened = await step("reopen_posts", () => restoreReopenedPosts(now));
  await step("prune_telegram", () => pruneTelegram(now));
  // Раз на добу: знімки реквізитів видалених акаунтів, у яких минув строк зберігання (lib/account/deletion.ts).
  const purged = isRetentionWindow(now) ? await step("purge_requisites", () => purgeExpiredRequisites(now)) : null;
  await step("prune_notifications", () => getDb().delete(notificationLog).where(and(lt(notificationLog.createdAt, now - WEEK_MS))));
  // Лічильники спроб і частоти потрібні лише на своє вікно (найдовше година).
  await step("prune_attempts", () => getDb().delete(authAttempts).where(lt(authAttempts.createdAt, now - ATTEMPTS_KEEP_MS)));
  // Прострочені сесії, коди входу й приймання, осиротілі фото чату: кожне у своєму кроці, збій одного не чіпає решту.
  const pruned = {
    requestDraftLinks: await step("prune_request_draft_links", () => pruneRequestDraftLinks(now)),
    sessions: await step("prune_sessions", () => pruneSessions(now)),
    emailCodes: await step("prune_email_codes", () => pruneEmailCodes(now)),
    releaseCodes: await step("prune_release_codes", () => pruneReleaseCodes(now)),
    chatPhotos: await step("prune_chat_photos", () => pruneOrphanAttachments(now)),
    requestFiles: await step("prune_request_files", () => pruneOrphanRequestFiles(now)),
  };
  const sweepFailed = failed.includes("sweep");
  return Response.json({ ok: failed.length === 0, failed, ...posted, removed: removal?.removed ?? null, withdrawn: removal?.withdrawn ?? null, edited, closed, reopened, renewalsAsked, expired, sweep, feeInvoices, placementInvoices, feeBooking, payReminders, feeReminders, purged, pruned }, { status: sweepFailed ? 500 : 200 });
};
