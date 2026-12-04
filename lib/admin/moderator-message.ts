export const MODERATOR_CASE_KINDS = ["complaint", "fee", "stage"] as const;

export namespace ModeratorMessageTypes {
  export type CaseKind = (typeof MODERATOR_CASE_KINDS)[number];
  export type Case = { dealId: string; kind: CaseKind; caseId: string; openedAt?: string };
}
