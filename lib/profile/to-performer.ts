// lib/profile/to-performer.ts
//
// Профіль → виконавець на карті. Тип тут ще той самий, що в демо
// (lib/map/types), тож карта, фільтри й підбір працюють без змін.

import { CITIES } from "@/lib/map/cities";
import { offsetKm } from "@/lib/map/scatter";
import type { City, Performer, PlacementTier, PortfolioWork, WorkKind } from "@/lib/map/types";
import { unitHash } from "@/lib/map/unit-hash";
import { profileTags, type Profile, type ProfileWork } from "./types";

/** Який умовний екран малювати на мініатюрі, поки немає скриншота. */
const KIND_BY_TAG: [string, WorkKind][] = [
  ["telegram-bot", "bot"], ["chat-bot", "bot"], ["viber-bot", "bot"], ["automation", "bot"],
  ["mobile-app", "app"], ["ios-app", "app"], ["android-app", "app"], ["flutter", "app"], ["react-native", "app"],
  ["crm", "dashboard"], ["dashboard", "dashboard"], ["admin-panel", "dashboard"], ["saas", "dashboard"], ["web-app", "dashboard"],
  ["ui-ux-design", "design"], ["branding", "design"], ["graphic-design", "design"],
];

const kindOf = (tags: string[]): WorkKind => {
  for (const [tag, kind] of KIND_BY_TAG) if (tags.includes(tag)) return kind;
  return "site";
};

const hueOf = (value: string) => {
  let hash = 0;
  for (const character of value) hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
  return hash % 360;
};

const toWork = (work: ProfileWork): PortfolioWork => ({
  id: work.id,
  title: work.title.trim() || "Без назви",
  kind: kindOf(work.tags),
  hue: hueOf(work.id + work.title),
  description: work.description.trim() || undefined,
  url: work.url.trim() || undefined,
  image: work.image.startsWith("/api/uploads/") ? work.image : undefined,
  tags: work.tags,
});

// Напрямки на суходіл за контуром карти для міст біля моря чи кордону.
// Кути в градусах від сходу проти годинникової стрілки, 360° = 0°.
const CITY_LAND_ARCS: Partial<Record<string, readonly [number, number]>> = {
  odesa: [65, 320],
  uzhhorod: [189, 440],
  mykolaiv: [282, 460],
  kherson: [360, 582],
};

const cityProfilePoint = (city: City, userId: string) => {
  const seed = `${city.id}:${userId}`;
  // Запас біля меж 2 і 5 км враховує наближення у offsetKm.
  const radiusKm = 2.05 + unitHash(`${seed}:radius`) * 2.9;
  const [startDeg, endDeg] = CITY_LAND_ARCS[city.id] ?? [0, 360];
  const angleDeg = startDeg + unitHash(`${seed}:direction`) * (endDeg - startDeg);
  const angleRad = (angleDeg * Math.PI) / 180;
  return offsetKm(city, radiusKm * Math.cos(angleRad), radiusKm * Math.sin(angleRad));
};

/** Ручна точка має пріоритет, інакше використовуємо сталу точку біля міста. */
export const profileToPerformer = (profile: Profile, userId: string, avatarIndex: number, tier: PlacementTier = 1): Performer | null => {
  const city = CITIES.find((item) => item.id === profile.cityId);
  if (!city) return null;
  const { lat, lng } = profile.location ?? cityProfilePoint(city, userId);
  return {
    id: `me-${userId}`,
    cityId: city.id,
    lat,
    lng,
    online: true,
    tier,
    avatarIndex,
    name: profile.name.trim(),
    specialty: profile.specialty.trim(),
    tags: profileTags(profile),
    bio: profile.bio.trim(),
    works: profile.works.map(toWork),
    photo: profile.photo || undefined,
    mine: true,
  };
};
