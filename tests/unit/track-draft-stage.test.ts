import { beforeEach, describe, expect, it, vi } from "vitest";
import { getConsent } from "@/kit/telemetry/client";
import { EVENTS } from "@/lib/telemetry/events";
import { track } from "@/lib/telemetry/track";
import { trackDraftStage } from "@/lib/telemetry/track-draft-stage";

vi.mock("@/kit/telemetry/client", () => ({ getConsent: vi.fn() }));
vi.mock("@/lib/telemetry/track", () => ({ track: vi.fn() }));

const sourceId = "rdl_1234567890abcdef";

beforeEach(() => vi.resetAllMocks());

describe("телеметрія підготовлених чернеток", () => {
  it("надсилає лише ID джерела і відому категорію помилки за явною згодою", () => {
    vi.mocked(getConsent).mockReturnValue("granted");
    trackDraftStage(EVENTS.draftLinkApplied, sourceId);
    trackDraftStage(EVENTS.draftLinkAuthFailed, sourceId, "email_code");
    expect(track).toHaveBeenNthCalledWith(1, EVENTS.draftLinkApplied, { draft_source_id: sourceId });
    expect(track).toHaveBeenNthCalledWith(2, EVENTS.draftLinkAuthFailed, { draft_source_id: sourceId, reason: "email_code" });
  });

  it("не надсилає подій без явної згоди, валідного ID чи з доказом замість ID", () => {
    for (const consent of ["unknown", "denied"] as const) {
      vi.mocked(getConsent).mockReturnValue(consent);
      trackDraftStage(EVENTS.draftLinkLoaded, sourceId);
    }
    vi.mocked(getConsent).mockReturnValue("granted");
    trackDraftStage(EVENTS.draftLinkLoaded, undefined);
    trackDraftStage(EVENTS.draftLinkLoaded, `${sourceId}.v2.${"a".repeat(64)}`);
    expect(track).not.toHaveBeenCalled();
  });
});
