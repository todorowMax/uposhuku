import { daysUntil } from "./deadline-date";
import type { DraftSnapshot } from "./draft";
import type { RequestDraft } from "./types";

export const draftWithCurrentDeadline = (draft: RequestDraft, now: Date) => {
  const expired = draft.deadlineDate && (daysUntil(draft.deadlineDate, now) ?? -1) < 0 ? draft.deadlineDate : null;
  return { draft: expired ? { ...draft, deadlineDate: null, deadline: null } : draft, expired };
};

/** Compare tag IDs without their display labels or order, and keep file IDs in their original order. */
const comparableDetails = (draft: RequestDraft) => {
  const date = draft.deadlineDate ?? null;
  return JSON.stringify([draft.tags.map(({ id }) => id).sort(), draft.files.map(({ id }) => id),
    date, date === null ? draft.deadline ?? null : null, draft.cityId ?? null, draft.channelOptIn !== false]);
};

export const sameDraftSnapshot = (left: DraftSnapshot, right: DraftSnapshot): boolean => {
  const a = left.draft;
  const b = right.draft;
  return a.text === b.text && a.text === b.text.trim() && Boolean(left.remote) === Boolean(right.remote) &&
    (a.budget ?? null) === (b.budget ?? null) && comparableDetails(a) === comparableDetails(b);
};

export const planDraftLinkMerge = ({ current, previous, incoming, normalized, editorOccupied, touched, replace }: {
  current: DraftSnapshot | null; previous: DraftSnapshot | null; incoming: DraftSnapshot; normalized: DraftSnapshot;
  editorOccupied: boolean; touched: boolean; replace: boolean;
}) => {
  const matches = (copy: DraftSnapshot) => sameDraftSnapshot(copy, incoming) || sameDraftSnapshot(copy, normalized);
  if (current && matches(current)) return editorOccupied ? "acknowledge" : "apply";
  if (!current && !touched) return "apply";
  if (previous && !matches(previous)) return "copies";
  return replace ? "swap" : "replace";
};
