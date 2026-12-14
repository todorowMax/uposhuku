import { EVENTS, WEB_VITAL_NAMES } from "./events";
import type { FirstVisitDataTypes } from "./first-visit-data";
import type { FirstVisitTypes } from "./first-visit.types";

const READINESS = [EVENTS.composerReady, EVENTS.performersReady, EVENTS.mapReady] as const;
export const SPEED_SIGNALS = [...READINESS, ...WEB_VITAL_NAMES, "explicit_search"] as const;

export namespace FirstVisitSpeedTypes {
  export type Signal = (typeof SPEED_SIGNALS)[number];
  export type Stats = { n: number; p50: number | null; p75: number | null; p90: number | null; missing: number; eligible: number };
  export type Group = {
    kind: FirstVisitTypes.VisitKind;
    release: string | null;
    device: "mobile" | "desktop" | "tablet" | "unknown";
    visits: number;
    lateMap: number;
    fallbacks: Record<FirstVisitTypes.FallbackReason, number>;
    signals: Record<Signal, Stats>;
  };
}

type Readiness = (typeof READINESS)[number];
type Series = { values: number[]; eligible: number };
type GroupIdentity = Pick<FirstVisitSpeedTypes.Group, "kind" | "release" | "device">;
type GroupSample = GroupIdentity & {
  visits: number;
  lateMap: number;
  fallbacks: FirstVisitSpeedTypes.Group["fallbacks"];
  series: Record<FirstVisitSpeedTypes.Signal, Series>;
};

const collectGroups = (sessions: FirstVisitDataTypes.Session[]) => {
  const groups = new Map<string, GroupSample>();
  for (const { views } of sessions) {
    for (const kind of ["navigation", "route"] as const) {
      const first = views.find((view) => view.kind === kind && view.started.path === "/");
      if (first) collectView(first, groups);
    }
  }
  return [...groups.values()];
};

const deviceGroup = (device: string | null): FirstVisitSpeedTypes.Group["device"] =>
  device === "mobile" || device === "tablet" || device === "desktop" ? device : "unknown";

const releaseGroup = (release: string | null) => release && /^[\da-f]{7,40}$/i.test(release) ? release : null;

const emptySeries = (): Series => ({ values: [], eligible: 0 });

const collectView = (view: FirstVisitDataTypes.View, groups: Map<string, GroupSample>) => {
  const { kind } = view;
  const device = deviceGroup(view.started.device);
  const release = releaseGroup(view.started.release);
  const key = JSON.stringify([release, kind, device]);
  const group = groups.get(key) ?? {
    kind, release, device, visits: 0, lateMap: 0, fallbacks: { webgl2: 0, initialization: 0, timeout: 0 },
    series: Object.fromEntries(SPEED_SIGNALS.map((signal) => [signal, emptySeries()])) as GroupSample["series"],
  };
  groups.set(key, group);
  group.visits++;
  observeReadiness(view, group);
  observeFallbacks(view, group);
  observeVitals(view, group);
  observeExplicitSearches(view, group.series.explicit_search);
};

const duration = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;

const fallbackReason = ({ reason }: FirstVisitDataTypes.Event["props"]): FirstVisitTypes.FallbackReason | null =>
  reason === "webgl2" || reason === "initialization" || reason === "timeout" ? reason : null;

const measureReadiness = ({ props }: FirstVisitDataTypes.Event, signal: Readiness) =>
  duration(signal === EVENTS.mapReady ? props.view_ms : props.ms);

const observeReadiness = ({ events }: FirstVisitDataTypes.View, group: GroupSample) => {
  const timeoutIndex = events.findIndex((event) => event.name === EVENTS.mapFallback && fallbackReason(event.props) === "timeout");
  for (const signal of READINESS) {
    const index = events.findIndex((event) => event.name === signal && measureReadiness(event, signal) !== null);
    const event = events[index];
    group.series[signal].eligible++;
    if (!event) continue;
    const value = measureReadiness(event, signal);
    if (value !== null) group.series[signal].values.push(value);
    if (signal === EVENTS.mapReady && timeoutIndex >= 0 && timeoutIndex < index) group.lateMap++;
  }
};

const observeFallbacks = ({ events }: FirstVisitDataTypes.View, group: GroupSample) => {
  const fallbacks = new Set(events.filter(({ name }) => name === EVENTS.mapFallback).map(({ props }) => fallbackReason(props)));
  for (const reason of fallbacks) {
    if (reason) group.fallbacks[reason]++;
  }
};

const isVitalName = (value: unknown): value is FirstVisitTypes.WebVitalName => WEB_VITAL_NAMES.some((name) => name === value);

const observeVitals = ({ events, kind }: FirstVisitDataTypes.View, group: GroupSample) => {
  if (kind !== "navigation") return;
  const metrics = new Map<FirstVisitTypes.WebVitalName, Map<string, number>>();
  for (const { name, props } of events) {
    if (name !== EVENTS.webVital || !isVitalName(props.metric) || typeof props.measurement_id !== "string") continue;
    const value = duration(props.value);
    if (value === null) continue;
    const measurements = metrics.get(props.metric) ?? new Map<string, number>();
    measurements.set(props.measurement_id, value);
    metrics.set(props.metric, measurements);
  }
  for (const signal of WEB_VITAL_NAMES) {
    const values = metrics.get(signal);
    group.series[signal].eligible += Math.max(1, values?.size ?? 0);
    if (values) group.series[signal].values.push(...values.values());
  }
};

const observeExplicitSearches = ({ events }: FirstVisitDataTypes.View, series: Series) => {
  const attempts = new Set<number>();
  const finished = new Map<number, number>();
  for (const { name, props } of events) {
    const id = props.search_attempt;
    if (typeof id !== "number" || !Number.isSafeInteger(id) || id < 1) continue;
    if (name === EVENTS.explicitSearchStarted) attempts.add(id);
    if (name !== EVENTS.searchResultsShown || props.origin !== "explicit" || !attempts.has(id) || finished.has(id)) continue;
    const value = duration(props.action_ms);
    if (value !== null) finished.set(id, value);
  }
  series.eligible += attempts.size;
  series.values.push(...finished.values());
};

const summary = ({ values, eligible }: Series): FirstVisitSpeedTypes.Stats => {
  const sorted = [...values].sort((a, b) => a - b);
  const at = (p: number) => sorted[Math.ceil(sorted.length * p) - 1] ?? null;
  return { n: sorted.length, p50: at(0.5), p75: at(0.75), p90: at(0.9), missing: eligible - sorted.length, eligible };
};

export const summarizeSpeed = (sessions: FirstVisitDataTypes.Session[]): FirstVisitSpeedTypes.Group[] =>
  collectGroups(sessions).map(({ series, ...group }) => ({
    ...group,
    signals: Object.fromEntries(SPEED_SIGNALS.map((signal) => [signal, summary(series[signal])])) as FirstVisitSpeedTypes.Group["signals"],
  }));
