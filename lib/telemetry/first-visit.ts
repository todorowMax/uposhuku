"use client";

import { configureClient, getConsent, onConsentChange, type EventProps } from "@/kit/telemetry/client";
import { clearBreadcrumbs } from "@/kit/telemetry/client/breadcrumbs";
import { EVENTS, WEB_VITAL_NAMES, type EventName } from "./events";
import type { FirstVisitTypes } from "./first-visit.types";
import { track } from "./track";

type View = {
  kind: FirstVisitTypes.VisitKind;
  startedAt: number;
  id: string | null;
  sequence: number;
  once: Set<EventName>;
  fallback: FirstVisitTypes.FallbackReason | null;
  explicitSearch: { at: number; attempt: number } | null;
  importedSearch: boolean;
  searchRevision: number;
  lastResult: string | null;
};

const isMeasuredPath = (path: string) => path === "/" || path === "/draft-request";
const browser = typeof window !== "undefined";
const documentPath = () => {
  const entry = performance.getEntriesByType?.("navigation")[0];
  return entry ? new URL(entry.name).pathname : window.location.pathname;
};
const initialPath = browser ? documentPath() : "";
let activePath = initialPath;
const makeView = (kind: FirstVisitTypes.VisitKind, startedAt: number): View => ({
  kind, startedAt, id: null, sequence: 0, once: new Set(), fallback: null, explicitSearch: null, importedSearch: false,
  searchRevision: 0, lastResult: null,
});
const initialView = isMeasuredPath(initialPath) ? makeView("navigation", 0) : null;
let activeView = initialView;
const visited = new Map<string, View>();
if (initialView) visited.set(initialPath, initialView);
let pendingProfile: { id: string; source: FirstVisitTypes.ProfileSource; view: View | null } | null = null;

if (browser) {
  // Дочірні ефекти можуть спрацювати до запуску Telemetry.
  configureClient({ storagePrefix: "vm" });
  onConsentChange((consent) => {
    if (consent !== "denied") return;
    clearBreadcrumbs();
    for (const view of visited.values()) view.explicitSearch = null;
    pendingProfile = null;
  });
  window.addEventListener("popstate", () => {
    const path = window.location.pathname;
    if (path === activePath || !visited.has(path)) return;
    activePath = path;
    activeView = visited.get(path) ?? null;
  });
}

const refreshRoute = (path: string) => {
  if (path === activePath) return;
  activePath = path;
  activeView = isMeasuredPath(path) ? makeView("route", performance.now()) : null;
  if (activeView) visited.set(path, activeView);
};

const canTrack = () => browser && getConsent() !== "denied";
const viewId = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (part) => part.toString(16).padStart(2, "0")).join("");

const openView = (view: View): string => {
  if (view.id) return view.id;
  view.id = viewId();
  track(EVENTS.firstVisitOpened, { view_id: view.id, view_kind: view.kind, view_seq: 0 });
  return view.id;
};

const getView = () => {
  if (!browser) return null;
  refreshRoute(window.location.pathname);
  return activeView;
};

const emit = (view: View, name: EventName, props?: EventProps) => {
  track(name, { ...props, view_id: openView(view), view_seq: ++view.sequence });
};

const elapsed = (startedAt: number) => Math.max(0, Math.round(performance.now() - startedAt));

const measureOnce = (name: EventName, view = getView()) => {
  if (!canTrack() || !view || view.once.has(name)) return;
  view.once.add(name);
  emit(view, name, { ms: elapsed(view.startedAt) });
};

const emitCurrent = (name: EventName, props?: EventProps) => {
  if (!canTrack()) return;
  const view = getView();
  if (view) emit(view, name, props);
};

const preserve = (name: EventName, props?: EventProps) => {
  if (!canTrack()) return;
  const view = getView();
  if (view) emit(view, name, props);
  else track(name, props);
};

export const startFirstVisitRoute = (pathname: string) => {
  if (!browser) return;
  // Під час швидкого переходу ефект старого маршруту міг ще лишитись у черзі.
  if (window.location.pathname !== pathname) return;
  refreshRoute(pathname);
  if (activeView && canTrack()) openView(activeView);
};

export const trackComposerReady = () => measureOnce(EVENTS.composerReady);
export const trackPerformersReady = () => measureOnce(EVENTS.performersReady);

export const trackComposerInputStarted = () => {
  const view = getView();
  if (!view) return;
  view.searchRevision++;
  view.explicitSearch = null;
  view.importedSearch = false;
  measureOnce(EVENTS.composerInputStarted, view);
};

export const trackFirstVisitFilter = () => {
  const view = getView();
  if (!view) return;
  view.searchRevision++;
  view.explicitSearch = null;
  view.importedSearch = false;
  if (canTrack()) emit(view, EVENTS.firstVisitFilter);
};

export const trackMapFallback = (reason: FirstVisitTypes.FallbackReason) => {
  const view = getView();
  if (!canTrack() || !view || view.fallback) return;
  view.fallback = reason;
  emit(view, EVENTS.mapFallback, { reason, ms: elapsed(view.startedAt) });
};

export const trackFirstVisitMapReady = (props: { ms: number }) => {
  if (!canTrack()) return;
  const view = getView();
  if (!view) {
    track(EVENTS.mapReady, props);
    return;
  }
  view.fallback = null;
  emit(view, EVENTS.mapReady, { ...props, view_ms: elapsed(view.startedAt) });
};

export const markExplicitSearch = () => {
  const view = getView();
  if (!canTrack() || !view) return;
  view.searchRevision++;
  view.explicitSearch = { at: performance.now(), attempt: view.searchRevision };
  view.importedSearch = false;
  emit(view, EVENTS.explicitSearchStarted, { search_attempt: view.searchRevision });
};

export const hasPendingExplicitSearch = () => Boolean(getView()?.explicitSearch);
export const hasPendingImportedSearch = () => Boolean(getView()?.importedSearch);

export const markImportedSearch = () => {
  const view = getView();
  if (!view) return;
  view.searchRevision++;
  view.importedSearch = true;
  view.explicitSearch = null;
  if (getConsent() === "granted") openView(view);
};

export const trackSearchResultsShown = ({ count, origin, hasTags, presentation }: FirstVisitTypes.SearchResult) => {
  const view = getView();
  if (!view) return;
  if (!canTrack()) return;
  if (origin === "import" && getConsent() !== "granted") return;
  const result = JSON.stringify([view.searchRevision, count, origin, hasTags, presentation]);
  if (view.lastResult === result) return;
  view.lastResult = result;
  const props: EventProps = { count, origin, has_tags: hasTags, presentation };
  if (origin === "explicit" && view.explicitSearch) {
    props.action_ms = elapsed(view.explicitSearch.at);
    props.search_attempt = view.explicitSearch.attempt;
  }
  if (origin === "explicit") view.explicitSearch = null;
  emit(view, EVENTS.searchResultsShown, props);
};

export const trackResultsListOpened = () => emitCurrent(EVENTS.resultsListOpened);

export const markPerformerProfileOpening = (id: string, source: FirstVisitTypes.ProfileSource) => {
  if (canTrack()) pendingProfile = { id, source, view: getView() };
};

export const trackPerformerProfileView = (id: string, props?: EventProps) => {
  const opening = pendingProfile?.id === id ? pendingProfile : null;
  pendingProfile = null;
  if (!canTrack()) return;
  const details = { ...props, profile_source: opening?.source ?? "other" };
  const view = opening?.view ?? getView();
  if (view) emit(view, EVENTS.performerProfileOpened, details);
  else track(EVENTS.performerProfileOpened, details);
};
export const trackPerformerCtaClicked = (props?: EventProps) => preserve(EVENTS.performerCtaClicked, props);
export const trackRequestSubmitClicked = (props?: EventProps) => preserve(EVENTS.requestSubmitClicked, props);
export const trackRequestPublishConfirmed = () => emitCurrent(EVENTS.requestPublishConfirmed);

type WebVital = { name: string; value: number; id: string; navigationType?: string };

export const trackFirstVisitWebVital = ({ name, value, id, navigationType }: WebVital) => {
  if (!canTrack() || !initialView || !initialView.id || navigationType === "back-forward-cache") return;
  if (!WEB_VITAL_NAMES.some((metric) => metric === name) || !Number.isFinite(value) || value < 0 || !/^[\w-]{1,100}$/.test(id)) return;
  emit(initialView, EVENTS.webVital, { metric: name, value, measurement_id: id });
};
