import { countGroups, filterPerformers } from "./groups";
import { compareMapPlacement } from "./placement-order";
import type { Performer } from "./types";
import { matchProfiles } from "@/lib/tags/match";

export type SpecialistCriteria = {
  requestTags: readonly string[];
  pickedTags: readonly string[];
  hasDescription: boolean;
  groups: readonly string[];
  cities: readonly string[];
  online: boolean;
  allPerformers: boolean;
};

export const specialistResults = (performers: Performer[], criteria: SpecialistCriteria) => {
  const { requestTags, pickedTags, hasDescription, groups: selectedGroups, cities, online, allPerformers } = criteria;
  const wanted = allPerformers ? [] : [...new Set([...requestTags, ...pickedTags])];
  const peopleById = new Map(performers.map((person) => [person.id, person]));
  const people = [...peopleById.values()];
  const matches = matchProfiles(wanted, people);
  const pool = filterPerformers(people, { matches, groups: [], cities, online });
  const ordered = filterPerformers(pool, { matches: null, groups: selectedGroups, cities: [], online: false }).sort(compareMapPlacement);
  const cityPool = filterPerformers(people, { matches, groups: selectedGroups, cities: [], online: false });
  // За нуля збігів усі публічні маркери лишаються на карті, але не входять у список і лічильник.
  const background = ordered.length === 0 ? people.sort(compareMapPlacement) : [];

  return {
    people: ordered,
    ids: ordered.map(({ id }) => id),
    pool,
    cityPool,
    background,
    groups: countGroups(pool, selectedGroups),
    wanted,
    restricted: Boolean(wanted.length || selectedGroups.length || cities.length || online),
    unrecognized: !allPerformers && hasDescription && requestTags.length === 0,
  };
};
