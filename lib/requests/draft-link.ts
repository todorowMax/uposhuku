import { z } from "zod";
import { isDraftReplyRef } from "./draft-value";
import { CITIES } from "@/lib/map/cities";
import { daysUntil, resolveDeadlineDate } from "@/lib/requests/deadline-date";
import { DEADLINES, REQUEST_TEXT_MAX, REQUEST_TEXT_MIN, type RequestDraft } from "@/lib/requests/types";
import { TAGS_BY_ID } from "@/lib/tags/dictionary";

export const DRAFT_LINK_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const draftLinkTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{32}$/);
export const resolveDraftLinkSchema = z.strictObject({ token: draftLinkTokenSchema });
const fields = z.strictObject({
  text: z.string().trim().min(REQUEST_TEXT_MIN).max(REQUEST_TEXT_MAX),
  replyRef: z.string().refine(isDraftReplyRef).optional(),
  tagIds: z.array(z.string().refine((id) => TAGS_BY_ID.has(id))).max(10).refine((ids) => new Set(ids).size === ids.length),
  budget: z.number().int().min(100).max(10_000_000).nullable(),
  deadline: z.enum(Object.keys(DEADLINES) as [keyof typeof DEADLINES, ...(keyof typeof DEADLINES)[]]).nullable(),
  deadlineDate: z.string().refine((date) => daysUntil(date, new Date(0)) !== null).nullable(),
  cityId: z.string().refine((id) => CITIES.some((city) => city.id === id)).nullable(),
}).refine((value) => value.deadline === null || value.deadlineDate === null);

export type DraftLinkInput = z.infer<typeof fields>;
export const createDraftLinkSchema = (now: Date) => fields.refine((value) =>
  value.deadlineDate === null || resolveDeadlineDate(value.deadlineDate, now).ok);
export const storedDraftLinkSchema = z.strictObject({ v: z.literal(1), input: fields });

/** Тільки перевірені поля; готова копія не має файлів, автора чи дозволу публікації в канал. */
export const draftLinkDraft = (input: DraftLinkInput): RequestDraft => ({
  text: input.text,
  tags: input.tagIds.map((id) => ({ id, label: TAGS_BY_ID.get(id)!.label })),
  budget: input.budget,
  deadline: input.deadline,
  deadlineDate: input.deadlineDate,
  cityId: input.cityId,
  files: [],
  channelOptIn: false,
});
