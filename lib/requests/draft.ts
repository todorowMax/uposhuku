// One write keeps the active draft and its alternatives together.
import { sameDraftSnapshot } from "./draft-link-merge";
import { isDraftRecord, isDraftSourceId, isDraftSourceProof, parseDraftValue } from "./draft-value";
import type { RequestDraft } from "./types";

export const DRAFT_STORAGE_KEY = "vm:request-draft";
const MAX_DRAFTS = 20;
const MAX_BYTES = 256 * 1024;
const MAX_LEGACY_LENGTH = 32_000;

export interface DraftSnapshot { draft: RequestDraft; remote?: boolean; fromLink?: boolean }
interface DraftMeta { imported?: boolean; attemptId?: string; remote?: boolean; fromLink?: boolean }
interface WriteOptions { pending?: boolean; explicitPublish?: boolean; meta?: DraftMeta; fork?: boolean }
export interface StoredDraft extends DraftSnapshot, DraftMeta {
  id: string;
  revision: string | null;
  updatedAt: number | null;
  sourceId?: string;
  sourceProof?: string;
  pending: boolean;
  explicitPublish?: true;
}

export type ConfirmedDraft = StoredDraft & { explicitPublish: true; pending: true; attemptId: string; revision: string };

export const isConfirmedDraft = (entry: StoredDraft | null): entry is ConfirmedDraft =>
  Boolean(entry?.explicitPublish === true && entry.pending && entry.attemptId && entry.revision);

interface DraftLibrary {
  version: 1;
  activeId: string | null;
  drafts: StoredDraft[];
}
type Ready = DraftLibrary & { kind: "ready"; current: StoredDraft | null };
type Unreadable = { kind: "invalid" | "unavailable"; current: StoredDraft | null; drafts: [] };
type DraftStorage = Ready | Unreadable;
type DraftWrite = { state: Ready } | { error: "storage" | "limit" | "stale" };

const empty = (): DraftLibrary => ({ version: 1, activeId: null, drafts: [] });
const ready = (library: DraftLibrary): Ready => ({
  ...library, kind: "ready", current: library.drafts.find(({ id }) => id === library.activeId) ?? null,
});
const unreadable = (kind: Unreadable["kind"], current: StoredDraft | null = null): Unreadable => ({ kind, current, drafts: [] });
const shortString = (value: unknown): value is string => typeof value === "string" && value.length > 0 && value.length <= 100;

const parseStored = (value: unknown) => {
  if (!isDraftRecord(value)) return null;
  const { remote, fromLink, imported, attemptId, pending } = value;
  const draft = parseDraftValue(value.draft);
  if (!draft || [remote, fromLink, imported].some((flag) => flag !== undefined && typeof flag !== "boolean")) return null;
  if (attemptId !== undefined && (typeof attemptId !== "string" || attemptId.length > 100)) return null;
  if (pending !== undefined && typeof pending !== "boolean") return null;
  return { draft, remote, fromLink, imported, attemptId, pending: pending === true,
    ...(pending === true && value.explicitPublish === true ? { explicitPublish: true } : {}),
  } as Omit<StoredDraft, "id" | "revision" | "updatedAt" | "sourceId" | "sourceProof">;
};

const parseEntry = (value: unknown): StoredDraft | null => {
  if (!isDraftRecord(value) || typeof value.pending !== "boolean") return null;
  const { id, revision, updatedAt, sourceId, sourceProof } = value;
  if (!shortString(id) || !shortString(revision)) return null;
  if (updatedAt !== null && (typeof updatedAt !== "number" || !Number.isSafeInteger(updatedAt) || updatedAt < 0 || updatedAt > 8.64e15)) return null;
  if (sourceId !== undefined && !isDraftSourceId(sourceId)) return null;
  const entry = parseStored(value);
  const proof = sourceId && isDraftSourceProof(sourceProof) && sourceProof.startsWith(`${sourceId}.`) ? sourceProof : undefined;
  return entry ? { ...entry, id, revision, updatedAt, sourceId, sourceProof: proof, fromLink: entry.fromLink ?? entry.imported } : null;
};

const legacyEntry = (value: unknown, id: string): StoredDraft | null => {
  const entry = parseStored(value);
  return entry ? { ...entry, id, revision: null, updatedAt: null, fromLink: entry.fromLink ?? entry.imported } : null;
};

const parseLegacy = (value: Record<string, unknown>, raw: string): DraftStorage => {
  if (raw.length > MAX_LEGACY_LENGTH) return unreadable("invalid");
  const current = typeof value.pending === "boolean" ? legacyEntry(value, "legacy-current") : null;
  const previous = legacyEntry(value.previous, "legacy-previous");
  const validCurrent = current || (value.draft === null && value.pending === false && previous);
  const validPrevious = value.previous === undefined || (previous && !previous.draft.files.length);
  if (!validCurrent || !validPrevious) return unreadable("invalid", current);
  return ready({ version: 1, activeId: current?.id ?? null, drafts: [current, previous].filter((entry) => entry !== null) });
};

const byteSize = (raw: string) => new TextEncoder().encode(raw).length;
const parseLibrary = (value: Record<string, unknown>, raw: string): DraftStorage => {
  if (value.version !== 1 || !Array.isArray(value.drafts) || value.drafts.length > MAX_DRAFTS || byteSize(raw) > MAX_BYTES) return unreadable("invalid");
  const drafts = value.drafts.map(parseEntry).filter((entry) => entry !== null);
  const ids = new Set(drafts.map(({ id }) => id));
  const sources = drafts.flatMap(({ sourceId }) => sourceId ? [sourceId] : []);
  const { activeId } = value;
  if (value.drafts.length !== ids.size || sources.length !== new Set(sources).size) return unreadable("invalid");
  if (activeId !== null && (typeof activeId !== "string" || !ids.has(activeId))) return unreadable("invalid");
  return ready({ version: 1, activeId, drafts });
};

const read = (): { state: DraftStorage; raw: string | null } => {
  let raw: string | null;
  try { raw = window.localStorage.getItem(DRAFT_STORAGE_KEY); } catch { return { state: unreadable("unavailable"), raw: null }; }
  if (raw === null) return { state: ready(empty()), raw };
  if (raw.length <= MAX_BYTES) {
    try {
      const value: unknown = JSON.parse(raw);
      if (isDraftRecord(value)) return { state: "version" in value ? parseLibrary(value, raw) : parseLegacy(value, raw), raw };
    } catch { /* Leave the malformed value intact. */ }
  }
  return { state: unreadable("invalid"), raw };
};

export const readDraftStorage = (): DraftStorage => read().state;
export const loadDraft = (): StoredDraft | null => {
  const state = readDraftStorage();
  return state.kind === "ready" ? state.current : null;
};

export const sameDraftRevision = (left: StoredDraft | null, right: StoredDraft | null): boolean =>
  left?.id === right?.id && left?.revision === right?.revision &&
  (left?.revision !== null || JSON.stringify(left) === JSON.stringify(right));

const commit = (library: DraftLibrary, expectedRaw: string | null): DraftWrite => {
  if (library.drafts.length > MAX_DRAFTS) return { error: "limit" };
  try {
    const drafts = library.drafts.map((entry) => entry.revision ? entry : {
      ...entry, revision: crypto.randomUUID(), attemptId: entry.pending ? entry.attemptId ?? crypto.randomUUID() : undefined,
    });
    const envelope = { version: 1 as const, activeId: library.activeId, drafts };
    const raw = JSON.stringify(envelope);
    if (byteSize(raw) > MAX_BYTES) return { error: "limit" };
    // A second read narrows the race window between tabs. localStorage offers no compare-and-swap.
    if (window.localStorage.getItem(DRAFT_STORAGE_KEY) !== expectedRaw) return { error: "stale" };
    if (raw !== expectedRaw) window.localStorage.setItem(DRAFT_STORAGE_KEY, raw);
    return { state: ready(envelope) };
  } catch { return { error: "storage" }; }
};

export const migrateDraftStorage = (): DraftStorage => {
  const { state, raw } = read();
  if (state.kind !== "ready" || !state.drafts.some(({ revision }) => revision === null)) return state;
  const result = commit(state, raw);
  return "state" in result ? result.state : readDraftStorage();
};

const revisedDraft = (entry: StoredDraft | null, draft: RequestDraft, { pending = false, explicitPublish, meta }: WriteOptions = {}): StoredDraft => {
  const next = { id: entry?.id ?? crypto.randomUUID(), revision: entry?.revision ?? null, updatedAt: entry?.updatedAt ?? null,
    sourceId: entry?.sourceId, sourceProof: entry?.sourceProof,
    remote: entry?.remote, fromLink: entry?.fromLink, imported: entry?.imported, ...meta,
    attemptId: pending ? meta?.attemptId ?? entry?.attemptId : undefined,
    explicitPublish: pending && explicitPublish ? true as const : undefined, draft, pending };
  return entry && JSON.stringify({ ...entry, ...next }) === JSON.stringify(entry) ? entry :
    { ...next, revision: crypto.randomUUID(), updatedAt: Date.now() };
};

const withActive = (state: Ready, entry: StoredDraft | null): DraftLibrary => ({
  version: 1,
  activeId: entry?.id ?? null,
  drafts: [...(entry ? [entry] : []), ...state.drafts.filter(({ id }) => id !== state.activeId)],
});

export const writeDraft = (draft: RequestDraft | null, expected: StoredDraft | null | undefined, options?: WriteOptions): DraftWrite => {
  const { state, raw } = read();
  if (state.kind !== "ready" || (draft && !parseDraftValue(draft))) return { error: "storage" };
  if (expected !== undefined && !sameDraftRevision(expected, state.current)) return { error: "stale" };
  const entry = draft && revisedDraft(options?.fork ? null : state.current, draft, options);
  const library = options?.fork && entry ? { ...state, activeId: entry.id, drafts: [entry, ...state.drafts] } : withActive(state, entry);
  return commit(library, raw);
};

export const saveDraft = (draft: RequestDraft, pending: boolean, meta?: DraftMeta): boolean =>
  "state" in writeDraft(draft, undefined, { pending, meta });

type DraftChoice = { id: string } | { sourceId: string; sourceProof?: string; source: DraftSnapshot; normalized: DraftSnapshot };
const matchingEntry = (drafts: StoredDraft[], choice: DraftChoice) => {
  if ("id" in choice) return drafts.find(({ id }) => id === choice.id);
  return drafts.find(({ sourceId }) => sourceId === choice.sourceId) ?? drafts.find((entry) =>
    !entry.sourceId && (sameDraftSnapshot(entry, choice.source) || sameDraftSnapshot(entry, choice.normalized)));
};

export const openStoredDraft = (expected: StoredDraft | null, live: DraftSnapshot | null, choice: DraftChoice): DraftWrite => {
  const { state, raw } = read();
  if (state.kind !== "ready") return { error: "storage" };
  if (!sameDraftRevision(expected, state.current)) return { error: "stale" };
  if (state.current?.pending || state.current?.draft.files.length) return { error: "stale" };
  if (live && (!parseDraftValue(live.draft) || live.draft.files.length)) return { error: "storage" };
  const saved = live ? revisedDraft(state.current, live.draft, { meta: live }) : state.current;
  const library = withActive(state, saved);
  const match = matchingEntry(library.drafts, choice);
  if ("id" in choice) return match && !match.pending && !match.draft.files.length ?
    commit({ ...library, activeId: match.id }, raw) : { error: "stale" };
  const sourceProof = choice.sourceProof ?? match?.sourceProof;
  const selected = match?.sourceId && match.sourceProof === sourceProof ? match : {
    ...(match ?? revisedDraft(null, choice.normalized.draft)), sourceId: choice.sourceId, sourceProof,
    fromLink: true, imported: true, revision: crypto.randomUUID(),
  };
  return commit({ ...library, activeId: selected.id, drafts: [selected, ...library.drafts.filter(({ id }) => id !== selected.id)] }, raw);
};

/** Remove an explicitly confirmed revision. Only a synchronized editor can authorize removing the active entry. */
export const deleteStoredDraft = (expected: StoredDraft, editor: StoredDraft | null): DraftWrite => {
  const { state, raw } = read();
  if (state.kind !== "ready") return { error: "storage" };
  const entry = state.drafts.find(({ id }) => id === expected.id);
  if (!entry || entry.pending || !sameDraftRevision(entry, expected)) return { error: "stale" };
  const active = entry.id === state.activeId;
  if (active && !sameDraftRevision(entry, editor)) return { error: "stale" };
  return commit({ ...state, activeId: active ? null : state.activeId, drafts: state.drafts.filter(({ id }) => id !== entry.id) }, raw);
};

/** Publication owns one revision. Removing it never promotes or overwrites an alternative. */
export const clearDraft = (expected?: StoredDraft): boolean => {
  const { state, raw } = read();
  if (state.kind !== "ready") return false;
  const current = expected ? state.drafts.find(({ id }) => id === expected.id) ?? null : state.current;
  if (!current || (expected && !sameDraftRevision(expected, current))) return false;
  const activeId = state.activeId === current.id ? null : state.activeId;
  return "state" in commit({ ...state, activeId, drafts: state.drafts.filter(({ id }) => id !== current.id) }, raw);
};
