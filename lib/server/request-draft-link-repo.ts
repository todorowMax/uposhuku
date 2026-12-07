import { and, eq, gt, isNull, isNotNull, lte, or } from "drizzle-orm";
import { requestDraftLinks } from "@/db/schema";
import { sha256Hex } from "@/kit/telemetry/core";
import { newId } from "@/lib/ids";
import { createDraftLinkSchema, DRAFT_LINK_TTL_MS, draftLinkDraft, draftLinkTokenSchema, storedDraftLinkSchema } from "@/lib/requests/draft-link";
import { getDb } from "./db";
import { signDraftSource } from "./request-draft-source";

export const draftLinkStorageFailure = (): never => { throw new Error("Request draft link storage failed"); };

const newToken = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

export const createRequestDraftLink = async (input: { draft: unknown; adminId: string }, now = Date.now()) => {
  const checked = createDraftLinkSchema(new Date(now)).safeParse(input.draft);
  if (!checked.success) return null;
  const token = newToken();
  const id = newId("rdl");
  const expiresAt = now + DRAFT_LINK_TTL_MS;
  await getDb().insert(requestDraftLinks).values({
    id, tokenHash: await sha256Hex(token), draftJson: JSON.stringify({ v: 1, input: checked.data }),
    createdByUserId: input.adminId, createdAt: now, expiresAt,
  }).catch(draftLinkStorageFailure);
  return { id, token, expiresAt };
};

export const resolveRequestDraftLink = async (token: string, now = Date.now()) => {
  if (!draftLinkTokenSchema.safeParse(token).success) return null;
  const [row] = await getDb().select({ id: requestDraftLinks.id, draftJson: requestDraftLinks.draftJson, expiresAt: requestDraftLinks.expiresAt })
    .from(requestDraftLinks).where(and(eq(requestDraftLinks.tokenHash, await sha256Hex(token)),
      isNull(requestDraftLinks.revokedAt), gt(requestDraftLinks.expiresAt, now))).limit(1).catch(draftLinkStorageFailure);
  if (!row) return null;
  let envelope: unknown;
  try { envelope = JSON.parse(row.draftJson); } catch { return null; }
  const checked = storedDraftLinkSchema.safeParse(envelope);
  if (!checked.success) return null;
  const sourceProof = await signDraftSource(row.id, checked.data.input.replyRef);
  return { draft: draftLinkDraft(checked.data.input), expiresAt: row.expiresAt, sourceId: row.id, ...(sourceProof ? { sourceProof } : {}) };
};

export const revokeRequestDraftLink = async (id: string, now = Date.now()) => {
  const rows = await getDb().update(requestDraftLinks).set({ revokedAt: now })
    .where(eq(requestDraftLinks.id, id)).returning({ id: requestDraftLinks.id }).catch(draftLinkStorageFailure);
  return rows.length > 0;
};

/** Читання не витрачає capability; прострочення діє навіть без cron. */
export const pruneRequestDraftLinks = async (now = Date.now()) =>
  (await getDb().delete(requestDraftLinks).where(or(lte(requestDraftLinks.expiresAt, now), isNotNull(requestDraftLinks.revokedAt)))
    .returning({ id: requestDraftLinks.id }).catch(draftLinkStorageFailure)).length;
