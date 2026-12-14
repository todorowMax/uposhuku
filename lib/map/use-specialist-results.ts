"use client";

import { useSyncExternalStore } from "react";
import { allPerformersStore } from "@/lib/feed/map-requests";
import { cityFilter, filterTags, groupFilter, onlineFilter } from "./filters";
import { performerSnapshotStore } from "./performers";
import { specialistSearchInput } from "./request-tags";
import { specialistResults } from "./specialist-results";

const stores = [performerSnapshotStore, specialistSearchInput, filterTags, groupFilter, cityFilter, onlineFilter, allPerformersStore] as const;
const subscribe = (listener: () => void) => {
  const cleanups = stores.map((store) => store.subscribe(listener));
  return () => cleanups.forEach((cleanup) => cleanup());
};

const initialResult = specialistResults(performerSnapshotStore.initial.performers, {
  requestTags: [], pickedTags: [], hasDescription: false, groups: [], cities: [], online: false, allPerformers: false,
});

let snapshot: { inputs: readonly unknown[]; result: ReturnType<typeof specialistResults> } | undefined;

const getResult = () => {
  const people = performerSnapshotStore.get().performers;
  const draft = specialistSearchInput.get();
  const pickedTags = filterTags.get();
  const groups = groupFilter.get();
  const cities = cityFilter.get();
  const online = onlineFilter.get();
  const allPerformers = allPerformersStore.get();
  const inputs = [people, draft, pickedTags, groups, cities, online, allPerformers] as const;
  if (snapshot && inputs.every((value, index) => value === snapshot?.inputs[index])) return snapshot.result;
  const result = specialistResults(people, { requestTags: draft.tags, hasDescription: draft.hasDescription, pickedTags, groups, cities, online, allPerformers });
  snapshot = { inputs, result };
  return result;
};

export const useSpecialistResults = () => useSyncExternalStore(subscribe, getResult, () => initialResult);
