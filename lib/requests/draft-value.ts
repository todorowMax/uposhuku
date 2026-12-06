import { isDeadline, type RequestDraft } from "./types";

export const isDraftRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
export const isDraftSourceId = (value: unknown): value is string => typeof value === "string" && /^rdl_[0-9a-f]{16}$/.test(value);
export const isDraftSourceProof = (value: unknown): value is string =>
  typeof value === "string" && value.length <= 150 && value.trim() === value && /^rdl_[0-9a-f]{16}\.[A-Za-z0-9_-]{0,64}\.[0-9a-f]{64}$/.test(value);
export const isDraftReplyRef = (value: unknown): value is string =>
  typeof value === "string" && value.length <= 64 && /^[A-Za-z0-9]/.test(value) && !/[^A-Za-z0-9_-]/.test(value);
const nullableString = (value: unknown, max: number) => value === undefined || value === null || (typeof value === "string" && value.length <= max);

/** Validate even browser storage: it can contain old, corrupted or externally changed data. */
export const parseDraftValue = (value: unknown): RequestDraft | null => {
  if (!isDraftRecord(value) || typeof value.text !== "string" || value.text.length > 4000) return null;
  if (!Array.isArray(value.tags) || value.tags.length > 30 || !value.tags.every((tag: unknown) => isDraftRecord(tag) && typeof tag.id === "string" && tag.id.length <= 100 && typeof tag.label === "string" && tag.label.length <= 200)) return null;
  if (!Array.isArray(value.files) || value.files.length > 10 || !value.files.every((file: unknown) => isDraftRecord(file) && Number.isSafeInteger(file.id) && Number(file.id) > 0)) return null;
  if (value.budget !== undefined && value.budget !== null && (typeof value.budget !== "number" || !Number.isFinite(value.budget) || value.budget < 0 || value.budget > 10_000_000)) return null;
  if (value.deadline !== undefined && value.deadline !== null && !isDeadline(value.deadline)) return null;
  if (!nullableString(value.deadlineDate, 10) || !nullableString(value.cityId, 100)) return null;
  if (value.channelOptIn !== undefined && typeof value.channelOptIn !== "boolean") return null;
  return value as unknown as RequestDraft;
};

