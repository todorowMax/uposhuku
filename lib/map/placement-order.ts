import { TIER_PX } from "@/lib/placement/tiers";
import { personFace } from "./cluster-faces";
import type { Performer } from "./types";

export const tierPx = (performer: Performer) => TIER_PX[performer.tier - 1];

export const compareMapPlacement = (a: Performer, b: Performer) =>
  b.tier - a.tier || (b.mapPriority ?? 0) - (a.mapPriority ?? 0) || a.id.localeCompare(b.id);

export const groupMembers = (people: Performer[], ids: ReadonlySet<string>) =>
  people.filter((person) => ids.has(person.id)).sort(compareMapPlacement);

export const personFeatures = (performers: Performer[], portraitSize: number) => {
  const ranked = [...performers].sort(compareMapPlacement);
  const features = ranked.map((person, index) => {
    const rank = ranked.length - index;
    return {
      type: "Feature" as const,
      id: person.id,
      geometry: { type: "Point" as const, coordinates: [person.lng, person.lat] },
      properties: {
        kind: "person",
        id: person.id,
        requestCount: 0,
        avatar: `avatar-${person.avatarIndex}`,
        size: tierPx(person) / portraitSize,
        rank,
        face: personFace(rank, person.avatarIndex),
      },
    };
  });
  // Стабільний вхід у кластеризацію: доплата змінює перший портрет, але географічна група та сама.
  return features.sort((a, b) => a.id.localeCompare(b.id));
};
