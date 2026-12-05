// A local draft survives sign-in and navigation. Never store a draft-link token here.
import { isDeadline, type RequestDraft } from "./types";

const KEY = "vm:request-draft";
const MAX_STORED = 32_000;
interface Stored { draft: RequestDraft; pending: boolean; imported?: boolean; attemptId?: string }
const record = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const nullableString = (value: unknown, max: number) => value === undefined || value === null || (typeof value === "string" && value.length <= max);

/** Validate even browser storage: it can contain old, corrupted or externally changed data. */
export const parseDraftValue = (value: unknown): RequestDraft | null => {
  if (!record(value) || typeof value.text !== "string" || value.text.length > 4000) return null;
  if (!Array.isArray(value.tags) || value.tags.length > 30 || !value.tags.every((tag: unknown) => record(tag) && typeof tag.id === "string" && tag.id.length <= 100 && typeof tag.label === "string" && tag.label.length <= 200)) return null;
  if (!Array.isArray(value.files) || value.files.length > 10 || !value.files.every((file: unknown) => record(file) && Number.isSafeInteger(file.id) && Number(file.id) > 0)) return null;
  if (value.budget !== undefined && value.budget !== null && (typeof value.budget !== "number" || !Number.isFinite(value.budget) || value.budget < 0 || value.budget > 10_000_000)) return null;
  if (value.deadline !== undefined && value.deadline !== null && !isDeadline(value.deadline)) return null;
  if (!nullableString(value.deadlineDate, 10) || !nullableString(value.cityId, 100)) return null;
  if (value.channelOptIn !== undefined && typeof value.channelOptIn !== "boolean") return null;
  return value as unknown as RequestDraft;
};

export const saveDraft = (draft: RequestDraft, pending: boolean, meta?: { imported?: boolean; attemptId?: string }): boolean => {
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ draft, pending, ...meta } satisfies Stored));
    return true;
  } catch { return false; }
};

/** A malformed saved value is still occupied: never overwrite it on import. */
export const hasStoredDraft = (): boolean => {
  try { return window.localStorage.getItem(KEY) !== null; } catch { return false; }
};

export const loadDraft = (): Stored | null => {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw || raw.length > MAX_STORED) return null;
    const value: unknown = JSON.parse(raw);
    if (!record(value) || typeof value.pending !== "boolean") return null;
    const draft = parseDraftValue(value.draft);
    if (value.imported !== undefined && typeof value.imported !== "boolean") return null;
    if (value.attemptId !== undefined && (typeof value.attemptId !== "string" || value.attemptId.length > 100)) return null;
    return draft ? { draft, pending: value.pending, ...(value.imported !== undefined ? { imported: value.imported } : {}), ...(value.attemptId !== undefined ? { attemptId: value.attemptId } : {}) } : null;
  } catch { return null; }
};

export const clearDraft = () => {
  try { window.localStorage.removeItem(KEY); } catch { /* Storage is unavailable. */ }
};
