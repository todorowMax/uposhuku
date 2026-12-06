import { afterAll, beforeAll, expect, it } from "vitest";
import { requestDraftLinks } from "@/db/schema";
import { createDraftLinkSchema, DRAFT_LINK_TTL_MS } from "@/lib/requests/draft-link";
import { getDb } from "@/lib/server/db";
import { createRequestDraftLink, pruneRequestDraftLinks, resolveRequestDraftLink, revokeRequestDraftLink } from "@/lib/server/request-draft-link-repo";
import { verifyDraftSource } from "@/lib/server/request-draft-source";
import { TAGS } from "@/lib/tags/dictionary";
import { makeUser, useTestD1 } from "../helpers/d1";

const now = Date.UTC(2026, 11, 5, 12);
const input = { text: "Потрібен майстер у Києві", tagIds: [TAGS[0].id], budget: null, deadline: null, deadlineDate: null, cityId: null };
let ctx: Awaited<ReturnType<typeof useTestD1>>;
beforeAll(async () => { ctx = await useTestD1(); await makeUser(ctx.db, "draft-admin"); });
afterAll(async () => { await ctx?.close(); });

it("strict input rejects unknown identity, labels, invalid amounts, dates and tags", () => {
  const schema = createDraftLinkSchema(new Date(now));
  expect(schema.parse(input)).toEqual(input);
  for (const patch of [
    { replyRef: "https://example.com" }, { replyRef: "second-version\n" }, { replyRef: "x".repeat(65) },
    { sourceUrl: "https://example.com" }, { userId: "author" }, { pending: true }, { files: [] }, { channelOptIn: true },
    { tagIds: ["unknown-tag"] }, { tagIds: [TAGS[0].id, TAGS[0].id] }, { budget: 99 }, { budget: 1.5 },
    { budget: 10_000_001 }, { deadlineDate: "2026-02-31" }, { deadlineDate: "2026-12-04" },
    { deadlineDate: "2026-12-07", deadline: "week" }, { text: "x".repeat(4001) },
  ]) expect(schema.safeParse({ ...input, ...patch }).success, JSON.stringify(patch)).toBe(false);
  expect(schema.safeParse({ ...input, replyRef: "primeglass-v2" }).success).toBe(true);
  expect(schema.safeParse({ ...input, budget: 100 }).success).toBe(true);
  expect(schema.safeParse({ ...input, budget: 10_000_000 }).success).toBe(true);
  expect(schema.safeParse({ ...input, deadlineDate: "2026-12-07" }).success).toBe(true);
  expect(schema.safeParse({ text: input.text }).success).toBe(false);
});

it("D1 stores only hash; repeat reads are stable and cannot create requests or ownership", async () => {
  const before = await ctx.db.prepare("select count(*) as n from requests").first();
  const link = await createRequestDraftLink({ draft: input, adminId: "draft-admin" }, now);
  expect(link).not.toBeNull();
  expect(link!.token).toMatch(/^[A-Za-z0-9_-]{32}$/);
  const rows = await getDb().select().from(requestDraftLinks);
  expect(rows).toHaveLength(1);
  expect(rows[0].tokenHash).toMatch(/^[0-9a-f]{64}$/);
  expect(JSON.stringify(rows)).not.toContain(link!.token);
  expect(link!.expiresAt).toBe(now + DRAFT_LINK_TTL_MS);
  const result = await resolveRequestDraftLink(link!.token, now);
  expect(result).toEqual({ expiresAt: link!.expiresAt, sourceId: link!.id, sourceProof: expect.any(String), draft: {
    text: input.text, tags: [{ id: TAGS[0].id, label: TAGS[0].label }], budget: null,
    deadline: null, deadlineDate: null, cityId: null, files: [], channelOptIn: false,
  } });
  expect(await verifyDraftSource(result?.sourceProof)).toEqual({ id: link!.id, replyRef: null });
  expect(result?.sourceProof).not.toContain(link!.token);
  expect(await resolveRequestDraftLink(link!.token, now + 1)).toEqual(result);
  expect(await getDb().select().from(requestDraftLinks)).toEqual(rows);
  expect(await ctx.db.prepare("select count(*) as n from requests").first()).toEqual(before);
  expect(await resolveRequestDraftLink(link!.id, now)).toBeNull();
  expect(await resolveRequestDraftLink("A".repeat(32), now)).toBeNull();
  expect(await resolveRequestDraftLink(link!.token, link!.expiresAt - 1)).toEqual(result);
  expect(await resolveRequestDraftLink(link!.token, link!.expiresAt)).toBeNull();
  expect(await pruneRequestDraftLinks(link!.expiresAt)).toBe(1);
  expect(await resolveRequestDraftLink(link!.token, now)).toBeNull();
});

it("revoke is repeatable and prune removes revoked text, retaining live links", async () => {
  const revoked = await createRequestDraftLink({ draft: input, adminId: "draft-admin" }, now);
  const live = await createRequestDraftLink({ draft: input, adminId: "draft-admin" }, now);
  expect(revoked!.token).not.toBe(live!.token);
  expect(await revokeRequestDraftLink(revoked!.id, now)).toBe(true);
  expect(await revokeRequestDraftLink(revoked!.id, now)).toBe(true);
  expect(await revokeRequestDraftLink("missing", now)).toBe(false);
  expect(await resolveRequestDraftLink(revoked!.token, now)).toBeNull();
  expect(await pruneRequestDraftLinks(now)).toBe(1);
  expect(await resolveRequestDraftLink(live!.token, now)).not.toBeNull();
  expect(await createRequestDraftLink({ draft: { ...input, budget: "1600" }, adminId: "draft-admin" }, now)).toBeNull();
});

it("keeps an elapsed source deadline editable without silently inventing a new deadline", async () => {
  const link = await createRequestDraftLink({ draft: { ...input, deadlineDate: "2026-12-05" }, adminId: "draft-admin" }, now);
  const result = await resolveRequestDraftLink(link!.token, now + 86_400_000);
  expect(result!.draft.deadlineDate).toBe("2026-12-05");
  expect(result!.draft.deadline).toBeNull();
});

it("storage failure never exposes the bound draft text or a Drizzle cause", async () => {
  await ctx.db.exec("CREATE TRIGGER reject_draft_link BEFORE INSERT ON request_draft_links BEGIN SELECT RAISE(ABORT, 'source-private-sentinel'); END");
  try {
    await expect(createRequestDraftLink({ draft: { ...input, text: "source-private-sentinel" }, adminId: "draft-admin" }, now))
      .rejects.toMatchObject({ message: "Request draft link storage failed" });
    try { await createRequestDraftLink({ draft: input, adminId: "draft-admin" }, now); }
    catch (error) {
      expect((error as Error).cause).toBeUndefined();
      expect((error as Error).stack).not.toContain("source-private-sentinel");
    }
  } finally { await ctx.db.exec("DROP TRIGGER reject_draft_link"); }
});
