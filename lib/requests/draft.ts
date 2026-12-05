// A local draft survives sign-in and navigation. Never store a draft-link token here.
import { isDeadline, type RequestDraft } from "./types";

const KEY = "vm:request-draft";
const MAX_STORED = 32_000;
export interface DraftSnapshot { draft: RequestDraft; remote?: boolean; fromLink?: boolean }
interface DraftMeta { imported?: boolean; attemptId?: string; remote?: boolean; fromLink?: boolean }
interface Stored extends DraftSnapshot, DraftMeta { pending: boolean }
type DraftStorage =
  | { kind: "ready"; current: Stored | null; previous: DraftSnapshot | null }
  | { kind: "invalid" | "unavailable"; current: Stored | null };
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

const parseSnapshot = (value: unknown): DraftSnapshot | null => {
  if (!record(value)) return null;
  const draft = parseDraftValue(value.draft);
  if (!draft || (value.remote !== undefined && typeof value.remote !== "boolean") ||
    (value.fromLink !== undefined && typeof value.fromLink !== "boolean")) return null;
  return { draft, ...(value.remote === true ? { remote: true } : {}),
    ...(typeof value.fromLink === "boolean" ? { fromLink: value.fromLink } : {}) };
};

const parseStored = (value: Record<string, unknown>): Stored | null => {
  const snapshot = parseSnapshot(value);
  if (!snapshot || typeof value.pending !== "boolean") return null;
  if (value.imported !== undefined && typeof value.imported !== "boolean") return null;
  if (value.attemptId !== undefined && (typeof value.attemptId !== "string" || value.attemptId.length > 100)) return null;
  return { ...snapshot, pending: value.pending, ...(value.imported !== undefined ? { imported: value.imported } : {}),
    ...(value.attemptId !== undefined ? { attemptId: value.attemptId } : {}) };
};

/** A malformed saved value is still occupied: never overwrite it on import. */
export const readDraftStorage = (): DraftStorage => {
  let raw: string | null;
  try { raw = window.localStorage.getItem(KEY); } catch { return { kind: "unavailable", current: null }; }
  if (raw === null) return { kind: "ready", current: null, previous: null };
  if (raw.length > MAX_STORED) return { kind: "invalid", current: null };
  try {
    const value: unknown = JSON.parse(raw);
    if (!record(value)) return { kind: "invalid", current: null };
    const current = parseStored(value);
    const previous = parseSnapshot(value.previous);
    const validCurrent = current !== null || (value.draft === null && value.pending === false && previous !== null);
    const validPrevious = value.previous === undefined || (previous !== null && previous.draft.files.length === 0);
    if (!validCurrent || !validPrevious) return { kind: "invalid", current };
    return { kind: "ready", current, previous };
  } catch { return { kind: "invalid", current: null }; }
};

const writeDraftStorage = (current: Stored | null, previous: DraftSnapshot | null): boolean => {
  try {
    const raw = JSON.stringify({ ...(current ?? { draft: null, pending: false }), ...(previous ? { previous } : {}) });
    if (raw.length > MAX_STORED) return false;
    window.localStorage.setItem(KEY, raw);
    return true;
  } catch { return false; }
};

export const saveDraft = (draft: RequestDraft, pending: boolean, meta?: DraftMeta): boolean => {
  const state = readDraftStorage();
  if (state.kind === "unavailable" || (state.kind === "invalid" && (meta?.imported || state.current))) return false;
  const carried = pending ? { remote: state.current?.remote, fromLink: state.current?.fromLink } : {};
  return writeDraftStorage({ draft, pending, ...carried, ...meta }, state.kind === "ready" ? state.previous : null);
};

/** Commit the two file-free copies together. A failed write leaves both copies untouched. */
export const swapDrafts = (current: DraftSnapshot, previous: DraftSnapshot | null): boolean => {
  if (!parseSnapshot(current) || current.draft.files.length || (previous && (!parseSnapshot(previous) || previous.draft.files.length))) return false;
  return writeDraftStorage({ ...current, pending: false, imported: true }, previous);
};

export const loadDraft = (): Stored | null => readDraftStorage().current;

export const clearDraft = () => {
  const state = readDraftStorage();
  if (state.kind !== "ready") return;
  if (state.previous) {
    writeDraftStorage(null, state.previous);
    return;
  }
  try { window.localStorage.removeItem(KEY); } catch { /* Storage is unavailable. */ }
};
