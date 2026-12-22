import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AnalyticsEvent, AnalyticsProvider } from "@/kit/telemetry/client";
import type * as AnalyticsModule from "@/kit/telemetry/client";
import type * as FirstVisitModule from "@/lib/telemetry/first-visit";

let client: typeof FirstVisitModule;
let kit: typeof AnalyticsModule;
let events: AnalyticsEvent[];
let now: number;

beforeEach(async () => {
  vi.resetModules();
  window.localStorage.clear();
  window.sessionStorage.clear();
  window.history.replaceState(null, "", "/");
  now = 0;
  vi.spyOn(window.performance, "now").mockImplementation(() => now);
  kit = await import("@/kit/telemetry/client");
  client = await import("@/lib/telemetry/first-visit");
  events = [];
  const provider: AnalyticsProvider = {
    id: "test",
    init: () => undefined,
    page: () => undefined,
    identify: () => undefined,
    track: (event) => events.push(event),
  };
  kit.configureClient({ storagePrefix: "vm" });
  kit.startAnalytics([provider]);
});

afterEach(() => {
  vi.restoreAllMocks();
  Object.defineProperty(navigator, "globalPrivacyControl", { configurable: true, value: undefined });
});

describe("first-visit browser telemetry", () => {
  it("uses navigation and entry clocks, deduplicates starts and restores the original view on back", () => {
    now = 300;
    client.trackComposerReady();
    now = 450;
    client.startFirstVisitRoute("/");
    client.trackComposerReady();
    client.trackPerformersReady();
    client.trackPerformersReady();
    client.trackComposerInputStarted();
    client.trackComposerInputStarted();

    window.history.pushState(null, "", "/draft-request");
    now = 500;
    client.startFirstVisitRoute("/draft-request");
    now = 550;
    client.trackComposerReady();

    window.history.replaceState(null, "", "/");
    window.dispatchEvent(new PopStateEvent("popstate"));
    client.startFirstVisitRoute("/");
    client.trackComposerReady();

    expect(events.map(({ name }) => name)).toEqual([
      "first_visit_opened", "composer_ready", "performers_ready", "composer_input_started", "first_visit_opened", "composer_ready",
    ]);
    const first = events[0].props;
    const second = events[4].props;
    expect(first).toMatchObject({ view_kind: "navigation", view_seq: 0 });
    expect(events[1].props).toMatchObject({ view_id: first?.view_id, ms: 300 });
    expect(second).toMatchObject({ view_kind: "route" });
    expect(second?.view_id).not.toBe(first?.view_id);
    expect(events[5].props).toMatchObject({ view_id: second?.view_id, ms: 50 });
  });

  it("keeps historical event props, tracks explicit result latency, and coalesces repeated renders", () => {
    now = 100;
    client.trackMapFallback("timeout");
    client.trackMapFallback("timeout");
    client.trackFirstVisitMapReady({ ms: 120 });
    client.markExplicitSearch();
    now = 150;
    const result = { count: 0, origin: "explicit", hasTags: false, presentation: "fallback" } as const;
    client.trackSearchResultsShown(result);
    client.trackSearchResultsShown(result);
    client.trackResultsListOpened();
    client.markPerformerProfileOpening("p-internal", "list");
    client.trackPerformerProfileView("p-internal", { from: "legacy" });
    client.trackRequestSubmitClicked({ tags: 1 });
    client.trackRequestPublishConfirmed();
    expect(events.map(({ name }) => name)).toEqual([
      "first_visit_opened", "map_fallback", "map_ready", "explicit_search_started", "search_results_shown", "results_list_opened", "performer_profile_opened",
      "request_submit_clicked", "request_publish_confirmed",
    ]);
    expect(events[2].props).toMatchObject({ ms: 120, view_ms: 100 });
    expect(events[4].props).toMatchObject({ count: 0, origin: "explicit", has_tags: false, presentation: "fallback", action_ms: 50, search_attempt: 1 });
    expect(events[6].props).toMatchObject({ from: "legacy", profile_source: "list" });
    expect(events[7].props).toMatchObject({ tags: 1 });
  });

  it("emits no new events or error breadcrumbs after denial or GPC", () => {
    Object.defineProperty(navigator, "globalPrivacyControl", { configurable: true, value: true });
    client.startFirstVisitRoute("/");
    client.trackComposerReady();
    client.trackRequestSubmitClicked();
    expect(events).toEqual([]);
    expect(kit.getBreadcrumbs()).toEqual([]);

    kit.writeConsent("granted");
    client.trackComposerInputStarted();
    expect(events.map(({ name }) => name)).toEqual(["first_visit_opened", "composer_input_started"]);
    kit.writeConsent("denied");
    client.trackRequestPublishConfirmed();
    expect(kit.getBreadcrumbs()).toEqual([]);
    expect(events.map(({ name }) => name)).toEqual(["first_visit_opened", "composer_input_started"]);
  });

  it("only sends imported result telemetry with explicit consent and sends profile source after navigation", () => {
    const result = { count: 2, origin: "import", hasTags: true, presentation: "map" } as const;
    client.markImportedSearch();
    expect(client.hasPendingImportedSearch()).toBe(true);
    client.trackSearchResultsShown(result);
    expect(events).toEqual([]);

    kit.writeConsent("granted");
    client.trackSearchResultsShown(result);
    client.markPerformerProfileOpening("public-profile", "list");
    window.history.pushState(null, "", "/p/public-profile");
    client.startFirstVisitRoute("/p/public-profile");
    client.trackPerformerProfileView("public-profile", { from: "profile_page" });
    expect(events.map(({ name }) => name)).toEqual(["first_visit_opened", "search_results_shown", "performer_profile_opened"]);
    expect(events[2].props).toEqual({
      from: "profile_page", profile_source: "list", view_id: events[0].props?.view_id, view_seq: 2,
    });
  });

  it("attaches hard-navigation web vitals to their document view even after a transition", () => {
    client.startFirstVisitRoute("/");
    window.history.pushState(null, "", "/draft-request");
    client.startFirstVisitRoute("/draft-request");
    client.trackFirstVisitWebVital({ name: "CLS", value: 0.015, id: "sample-001" });
    client.trackFirstVisitWebVital({ name: "CLS", value: 0.08, id: "sample-001" });
    expect(events.slice(2).map(({ name, props }) => ({ name, props }))).toEqual([
      { name: "web_vital", props: expect.objectContaining({ view_id: events[0].props?.view_id, metric: "CLS", value: 0.015, measurement_id: "sample-001" }) },
      { name: "web_vital", props: expect.objectContaining({ view_id: events[0].props?.view_id, metric: "CLS", value: 0.08, measurement_id: "sample-001" }) },
    ]);
  });
});
