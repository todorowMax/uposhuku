import type { WEB_VITAL_NAMES } from "./events";

export namespace FirstVisitTypes {
  export type VisitKind = "navigation" | "route";
  export type FallbackReason = "webgl2" | "initialization" | "timeout";
  export type SearchOrigin = "input" | "filter" | "explicit" | "import" | "initial";
  export type SearchPresentation = "map" | "list" | "fallback";
  export type ProfileSource = "list" | "map" | "other";
  export type SearchResult = { count: number; origin: SearchOrigin; hasTags: boolean; presentation: SearchPresentation };
  export type WebVitalName = (typeof WEB_VITAL_NAMES)[number];
}
