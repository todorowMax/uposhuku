// GET /api/map/performers — виконавці з акаунтів, які зараз на карті: профіль
// опубліковано й розміщення оплачено (рівень 2 і вище). Відкрито всім, навіть
// гостю. Поруч `total`: скільки спеціалістів опубліковано всього. Віддаємо лише те, що видно на карті: ні пошти, ні id користувача
// (id виконавця — me-<userId>, як у профілях).

import { PLACEMENT_TOTAL_PRIVACY } from "@/lib/legal/config";
import { acceptedSince } from "@/lib/server/legal-repo";
import { offMapTags } from "@/lib/map/coverage";
import { tagLabel } from "@/lib/tags/engine";
import { profileToPerformer } from "@/lib/profile/to-performer";
import { listPublishedProfiles } from "@/lib/server/profile-repo";
import { mapPlacementSnapshot } from "@/lib/server/placement-repo";
import { onlineUsers } from "@/lib/server/presence-repo";
import { allPerformerStats } from "@/lib/server/stats-repo";
import { edgeCached } from "@/lib/server/edge-cache";
import { failure } from "@/lib/server/route";
import { managedTiers } from "@/lib/server/managed-performer-status";

/** Скільки секунд карта береться з кешу краю (спільний для всіх, лише публічні дані: `mine` завжди false). */
const MAP_CACHE_TTL = 20;

const compute = async () => {
  const [profiles, placement, stats, online, managed] = await Promise.all([listPublishedProfiles(), mapPlacementSnapshot(), allPerformerStats(), onlineUsers(), managedTiers()]);
  const publicTotals = await acceptedSince([...placement.balances.keys()].filter((id) => profiles.has(id)), "privacy", PLACEMENT_TOTAL_PRIVACY);
  const onMapUsers = new Set<string>();
  const visible = [...profiles]
    .flatMap(([userId, profile]) => {
      const managedTier = managed.get(userId);
      const tier = managedTier ?? placement.tiers.get(userId) ?? 1;
      if (tier < 2) return [];
      const performer = profileToPerformer(profile, userId, 0, tier);
      if (!performer) return [];
      onMapUsers.add(userId);
      const balance = placement.balances.get(userId);
      return [{
        total: balance?.total ?? 0,
        reachedAt: balance?.reachedAt ?? 0,
        person: {
          ...performer, mine: false, online: online.has(userId), stats: stats.get(performer.id),
          ...(managedTier && { managed: true as const }),
          ...(balance && !managedTier && publicTotals.has(userId) && { placementTotal: balance.total }),
        },
      }];
    })
    .sort((a, b) => b.person.tier - a.person.tier || b.total - a.total || a.reachedAt - b.reachedAt || a.person.id.localeCompare(b.person.id))
    .slice(0, 500);
  const performers = visible.map(({ person }, index) => ({ ...person, mapPriority: visible.length - index }));
  // Усього спеціалістів з опублікованим профілем: більше, ніж на карті, бо без платного розміщення (рівень 1) на карті не видно.
  const total = Math.max(performers.length, [...profiles.keys()].filter((userId) => !userId.startsWith("demo-")).length);
  // Опубліковані без розміщення на карті: лише теги й скільки людей назвало кожен, без імен і id (ні в кого з них немає картки на карті).
  const offMap = [...profiles].filter(([userId]) => !userId.startsWith("demo-") && !onMapUsers.has(userId)).map(([, profile]) => profile.tags);
  return { performers, total, offMapTags: offMapTags(offMap, tagLabel) };
};

export const GET = async (request: Request) => {
  try {
    return await edgeCached({ request, name: "map-performers", ttl: MAP_CACHE_TTL, compute });
  } catch (error) {
    return failure(error);
  }
};
