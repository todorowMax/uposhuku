// lib/profile/own-performer.ts
//
// Свій профіль на повному екрані /p/me-<id>. Те, що прийшло з сервера разом зі сторінкою, після правки в редакторі
// застаріває, тож тексти, фото, роботи й теги беремо зі щойно збереженого профілю, а цифри, рівень розміщення й
// присутність лишаємо ті, що дав сервер.

import type { Performer } from "@/lib/map/types";
import { profileToPerformer } from "@/lib/profile/to-performer";
import type { Profile } from "@/lib/profile/types";

export const ownPerformer = ({ shown, profile, userId, stats }: { shown: Performer; profile: Profile; userId: string; stats: Performer["stats"] }): Performer => {
  // Без відомого міста перетворити профіль нема на що: лишаємо те, що показували.
  const fresh = profileToPerformer(profile, userId, shown.avatarIndex, shown.tier);
  return { ...(fresh ?? shown), online: shown.online, stats: shown.stats ?? stats, mine: true };
};
