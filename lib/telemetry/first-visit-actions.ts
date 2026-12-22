import { EVENTS } from "./events";
import type { FirstVisitDataTypes } from "./first-visit-data";
import type { FirstVisitTypes } from "./first-visit.types";

export namespace FirstVisitActionTypes {
  export type Steps = {
    entered: number;
    inputOrFilter: number;
    results: number;
    opened: number;
    listOpened: number;
    profileOpened: number;
    submits: number;
    confirmed: number;
    performerEntry: number;
    draftImported: number;
  };
  export type Search = {
    origin: Extract<FirstVisitTypes.SearchOrigin, "input" | "filter" | "explicit">;
    hasTags: boolean;
    count: "zero" | "some";
    sessions: number;
    opened: number;
  };
  export type ProfileSources = Record<FirstVisitTypes.ProfileSource, number>;
}

type SessionSearch = Pick<FirstVisitActionTypes.Search, "origin" | "hasTags" | "count"> & { opened: boolean };
type ActionSession = {
  steps: FirstVisitActionTypes.Steps;
  searches: Map<string, SessionSearch>;
  profileSources: Set<FirstVisitTypes.ProfileSource>;
};
type PublicationFlow = { submittedAt: number | null; confirmedAt: number | null; sameViewConfirmed: boolean };

const emptyActions = (): FirstVisitActionTypes.Steps => ({
  entered: 0, inputOrFilter: 0, results: 0, opened: 0, listOpened: 0, profileOpened: 0,
  submits: 0, confirmed: 0, performerEntry: 0, draftImported: 0,
});

const searchGroup = ({ origin, count, has_tags: hasTags }: FirstVisitDataTypes.Event["props"]): SessionSearch | null => {
  if (origin !== "input" && origin !== "filter" && origin !== "explicit") return null;
  if (typeof count !== "number" || !Number.isSafeInteger(count) || count < 0 || typeof hasTags !== "boolean") return null;
  return { origin, count: count === 0 ? "zero" : "some", hasTags, opened: false };
};

const searchKey = ({ origin, count, hasTags }: SessionSearch) => `${origin}:${count}:${hasTags}`;

const recordSearch = (searches: Map<string, SessionSearch>, result: SessionSearch) => {
  const key = searchKey(result);
  const prior = searches.get(key);
  if (prior) return prior;
  searches.set(key, result);
  return result;
};

const observeOpening = (event: FirstVisitDataTypes.Event, session: ActionSession): boolean => {
  if (event.name === EVENTS.resultsListOpened) {
    session.steps.listOpened = 1;
    return true;
  }
  if (event.name !== EVENTS.performerProfileOpened) return false;
  const { profile_source: source } = event.props;
  if (source !== "list" && source !== "map" && source !== "other") return false;
  session.steps.profileOpened = 1;
  session.profileSources.add(source);
  return true;
};

const observeResult = (event: FirstVisitDataTypes.Event, session: ActionSession) => {
  const result = searchGroup(event.props);
  if (!result) return null;
  session.steps.results = 1;
  return recordSearch(session.searches, result);
};

const observeSearch = (view: FirstVisitDataTypes.View, session: ActionSession) => {
  let engaged = false;
  let visible: SessionSearch | null = null;
  for (const event of view.events) {
    if (event.name === EVENTS.composerInputStarted || event.name === EVENTS.firstVisitFilter) {
      engaged = true;
      session.steps.inputOrFilter = 1;
    }
    if (event.name === EVENTS.searchResultsShown) visible = engaged ? observeResult(event, session) : null;
    if (visible && observeOpening(event, session)) {
      visible.opened = true;
      session.steps.opened = 1;
    }
  }
};

const observeBranches = (view: FirstVisitDataTypes.View, steps: FirstVisitActionTypes.Steps): PublicationFlow => {
  const flow: PublicationFlow = { submittedAt: null, confirmedAt: null, sameViewConfirmed: false };
  for (const event of view.events) {
    if (event.name === EVENTS.requestSubmitClicked) flow.submittedAt = Math.min(flow.submittedAt ?? Infinity, event.ts);
    if (event.name === EVENTS.requestPublishConfirmed) {
      flow.confirmedAt = Math.max(flow.confirmedAt ?? -Infinity, event.ts);
      if (flow.submittedAt !== null) flow.sameViewConfirmed = true;
    }
    if (event.name === EVENTS.performerCtaClicked) steps.performerEntry = 1;
  }
  return flow;
};

const confirmedAfterSubmit = (candidate: PublicationFlow, flows: PublicationFlow[]) => {
  if (candidate.sameViewConfirmed) return true;
  const { confirmedAt } = candidate;
  if (confirmedAt === null) return false;
  return flows.some((other) => other !== candidate && other.submittedAt !== null && other.submittedAt < confirmedAt);
};

export const summarizeActions = (sessions: FirstVisitDataTypes.Session[]) => {
  const actions = emptyActions();
  const searches = new Map<string, FirstVisitActionTypes.Search>();
  const profileSources: FirstVisitActionTypes.ProfileSources = { list: 0, map: 0, other: 0 };
  for (const session of sessions) {
    const steps = emptyActions();
    const observed: ActionSession = { steps, searches: new Map(), profileSources: new Set() };
    steps.entered = 1;
    steps.draftImported = Number(session.draftAppliedAt !== null);
    const flows = session.views.map((view) => {
      observeSearch(view, observed);
      return observeBranches(view, steps);
    });
    steps.submits = Number(flows.some((flow) => flow.submittedAt !== null));
    steps.confirmed = Number(flows.some((flow) => confirmedAfterSubmit(flow, flows)));
    for (const key of Object.keys(actions) as (keyof FirstVisitActionTypes.Steps)[]) actions[key] += steps[key];
    for (const source of observed.profileSources) profileSources[source]++;
    for (const [key, { opened, ...search }] of observed.searches) {
      const total = searches.get(key) ?? { ...search, opened: 0, sessions: 0 };
      total.sessions++;
      total.opened += Number(opened);
      searches.set(key, total);
    }
  }
  return { actions, searches: [...searches.values()], profileSources };
};
