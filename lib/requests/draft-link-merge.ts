import { daysUntil } from "./deadline-date";
import type { DraftSnapshot } from "./draft";
import { formChanged, formFromRequest } from "./edit-draft";
import type { RequestDraft } from "./types";

export const draftWithCurrentDeadline = (draft: RequestDraft, now: Date) => {
  const expired = draft.deadlineDate && (daysUntil(draft.deadlineDate, now) ?? -1) < 0 ? draft.deadlineDate : null;
  return { draft: expired ? { ...draft, deadlineDate: null, deadline: null } : draft, expired };
};

/** Ignore display labels and tag order, not people’s text edits or the place/channel choices. */
export const sameDraftSnapshot = (left: DraftSnapshot, right: DraftSnapshot): boolean =>
  left.draft.text === right.draft.text && Boolean(left.remote) === Boolean(right.remote) &&
  !formChanged(left.draft, formFromRequest(right.draft));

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
