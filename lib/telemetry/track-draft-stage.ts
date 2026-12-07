"use client";

import { getConsent } from "@/kit/telemetry/client";
import { isDraftSourceId } from "@/lib/requests/draft-value";
import type { EVENTS } from "./events";
import { track } from "./track";

type DraftStage = (typeof EVENTS)[
  "draftLinkLoaded" | "draftLinkApplied" | "draftLinkSubmitStarted" |
  "draftLinkAuthRequired" | "draftLinkAuthFailed" | "draftLinkPublishReached" | "draftLinkPublishFailed"
];

type DraftStageReason = "email_send" | "email_code" | "phone_required" | "fee_overdue" | "publish_error";

/** Аналітика чернетки містить лише ID джерела і відому категорію помилки. */
export const trackDraftStage = (name: DraftStage, sourceId: unknown, reason?: DraftStageReason): void => {
  if (!isDraftSourceId(sourceId) || getConsent() !== "granted") return;
  track(name, { draft_source_id: sourceId, ...(reason ? { reason } : {}) });
};
