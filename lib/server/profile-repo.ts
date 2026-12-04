// lib/server/profile-repo.ts
//
// Профілі виконавців на D1: profiles + profile_tags (заявлені теги) +
// projects + project_tags (підтверджені). Збереження одним батчем, щоб
// профіль не лишився напівзаписаним.

import { and, asc, eq, inArray, isNull, notLike } from "drizzle-orm";
import { managedPerformers, profileTags, profiles, projectTags, projects } from "@/db/schema";
import { CITIES } from "@/lib/map/cities";
import { toPublicProfile, type PublicProfile } from "@/lib/profile/public";
import { emptyProfile, type Profile, type ProfileWork } from "@/lib/profile/types";
import { getDb, inChunks, type Db } from "./db";
import { getManagedTier } from "./managed-performer-status";
import { reviewsFor } from "./review-repo";
import { performerStatsOf } from "./stats-repo";

const iso = (value: number) => new Date(value).toISOString();

/** Збирає профіль з рядків кількох таблиць. */
type TagRow = { tagId: string; source: "auto" | "manual" | "hidden" };

/** Рядки тегів → підсумок (без прихованих), ручні й приховані. */
const splitTags = (rows: TagRow[]) => ({
  tags: rows.filter((row) => row.source !== "hidden").map((row) => row.tagId),
  manualTags: rows.filter((row) => row.source === "manual").map((row) => row.tagId),
  hiddenTags: rows.filter((row) => row.source === "hidden").map((row) => row.tagId),
});

/** Підсумок + ручні + приховані → рядки з джерелом. */
const tagRows = (tags: string[], manualTags: string[], hiddenTags: string[]): TagRow[] => [
  ...tags.map((tagId): TagRow => ({ tagId, source: manualTags.includes(tagId) ? "manual" : "auto" })),
  ...hiddenTags.filter((tagId) => !tags.includes(tagId)).map((tagId): TagRow => ({ tagId, source: "hidden" })),
];

const assemble = (
  row: typeof profiles.$inferSelect,
  tags: TagRow[],
  works: { project: typeof projects.$inferSelect; tags: TagRow[] }[],
): Profile => ({
  name: row.name,
  cityId: row.cityId,
  location: row.lat !== null && row.lng !== null ? { lat: row.lat, lng: row.lng } : null,
  specialty: row.specialty,
  bio: row.bio,
  ...splitTags(tags),
  works: works.map(({ project, tags: workTags }): ProfileWork => ({ id: project.id.slice(project.userId.length + 1), title: project.title, description: project.description, url: project.url, image: project.image, ...splitTags(workTags) })),
  photo: row.photo,
  published: row.published,
  updatedAt: iso(row.updatedAt),
});

/** Профілі за списком користувачів, у три запити замість N. */
const load = async (rows: (typeof profiles.$inferSelect)[]): Promise<Map<string, Profile>> => {
  const result = new Map<string, Profile>();
  if (rows.length === 0) return result;
  const db = getDb();
  const ids = rows.map((row) => row.userId);
  const [profileTagRows, projectRows] = await Promise.all([
    inChunks(ids, (chunk) => db.select().from(profileTags).where(inArray(profileTags.userId, chunk))),
    inChunks(ids, (chunk) => db.select().from(projects).where(inArray(projects.userId, chunk)).orderBy(asc(projects.position))),
  ]);
  const workTagRows = await inChunks(
    projectRows.map((project) => project.id),
    (chunk) => db.select().from(projectTags).where(inArray(projectTags.projectId, chunk)),
  );
  for (const row of rows) {
    result.set(
      row.userId,
      assemble(
        row,
        profileTagRows.filter((tag) => tag.userId === row.userId),
        projectRows
          .filter((project) => project.userId === row.userId)
          .map((project) => ({ project, tags: workTagRows.filter((tag) => tag.projectId === project.id) })),
      ),
    );
  }
  return result;
};

export const getProfile = async (userId: string): Promise<Profile | null> => {
  const [row] = await getDb().select().from(profiles).where(eq(profiles.userId, userId)).limit(1);
  if (!row) return null;
  return (await load([row])).get(userId) ?? null;
};

/** Чи бачать профіль інші: опублікований і з відомим містом. Чернетку, прихований і видалений не показуємо ніде. */
export const isPublicProfile = (profile: { published: boolean; cityId: string }): boolean => profile.published && CITIES.some((city) => city.id === profile.cityId);

/**
 * Публічний профіль для сторінки /p/<id> (id виду me-<userId>): лише опублікований, з відгуками й цифрами, без пошти
 * та службових полів (lib/profile/public.ts). Не опублікований, невідомий і з невідомим містом дають null.
 */
export const getPublicProfile = async (id: string): Promise<PublicProfile | null> => {
  if (!id.startsWith("me-")) return null;
  const userId = id.slice(3);
  const profile = userId ? await getProfile(userId) : null;
  if (!profile || !isPublicProfile(profile)) return null;
  const [reviews, stats, tier] = await Promise.all([reviewsFor(id), performerStatsOf(userId), getManagedTier(userId)]);
  const publicProfile = toPublicProfile({ profile, userId, reviews, stats });
  return tier ? { ...publicProfile, managed: true } : publicProfile;
};

/** Профілі за списком користувачів пачкою (без запиту на кожного): userId → профіль; відсутні в мапі. */
export const getProfiles = async (userIds: string[]): Promise<Map<string, Profile>> => {
  const unique = [...new Set(userIds)];
  if (unique.length === 0) return new Map();
  const rows = await inChunks(unique, (chunk) => getDb().select().from(profiles).where(inArray(profiles.userId, chunk)));
  return load(rows);
};

export type ProfileCard = { name: string; photo: string; specialty: string; /** Бачать інші (`isPublicProfile`). */ isPublic: boolean };

/** Лише те, що потрібне картці розмови: імʼя, фото, спеціальність і чи профіль видно іншим. Без тегів і робіт, одним запитом на порцію. */
export const getProfileCards = async (userIds: string[]): Promise<Map<string, ProfileCard>> => {
  const unique = [...new Set(userIds)];
  const rows = await inChunks(unique, (chunk) =>
    getDb()
      .select({ userId: profiles.userId, name: profiles.name, photo: profiles.photo, specialty: profiles.specialty, published: profiles.published, cityId: profiles.cityId })
      .from(profiles)
      .where(inArray(profiles.userId, chunk)),
  );
  return new Map(rows.map((row) => [row.userId, { name: row.name, photo: row.photo, specialty: row.specialty, isPublic: isPublicProfile(row) }]));
};

/** Усі опубліковані профілі: карта, підбір, стрічка. */
export const listPublishedProfiles = async (): Promise<Map<string, Profile>> => {
  const rows = await getDb().select().from(profiles).where(eq(profiles.published, true));
  return load(rows);
};

/** Id опублікованих профілів без самих профілів: для карти сайту (без фото й робіт). Демо-виконавців з сіда не віддаємо. */
export const listPublishedProfileIds = async (): Promise<string[]> =>
  (await getDb().select({ userId: profiles.userId }).from(profiles)
    .leftJoin(managedPerformers, eq(managedPerformers.userId, profiles.userId))
    .where(and(eq(profiles.published, true), notLike(profiles.userId, "demo-%"), isNull(managedPerformers.userId)))).map((row) => row.userId);

export const profileSaveStatements = async (db: Db, userId: string, profile: Profile) => {
  const row = {
    userId,
    name: profile.name,
    cityId: profile.cityId,
    lat: profile.location?.lat ?? null,
    lng: profile.location?.lng ?? null,
    specialty: profile.specialty,
    bio: profile.bio,
    photo: profile.photo,
    published: profile.published,
    updatedAt: Date.now(),
  };
  const existing = await db.select({ id: projects.id }).from(projects).where(eq(projects.userId, userId));
  // Id роботи в базі унікальний на всіх: префікс користувача, який при читанні знімаємо.
  const works = profile.works.map((work, position) => ({ id: `${userId}:${work.id}`, position, work }));
  const own = tagRows(profile.tags, profile.manualTags, profile.hiddenTags);
  const save = db.insert(profiles).values(row).onConflictDoUpdate({ target: profiles.userId, set: row });
  return [
    save,
    db.delete(profileTags).where(eq(profileTags.userId, userId)),
    ...(existing.length ? [db.delete(projects).where(inArray(projects.id, existing.map((project) => project.id)))] : []),
    ...(own.length ? [db.insert(profileTags).values(own.map((tag) => ({ userId, ...tag })))] : []),
    ...works.map(({ id, position, work }) => db.insert(projects).values({ id, userId, position, title: work.title, description: work.description, url: work.url, image: work.image })),
    ...works.flatMap(({ id, work }) => {
      const rows = tagRows(work.tags, work.manualTags, work.hiddenTags);
      return rows.length ? [db.insert(projectTags).values(rows.map((tag) => ({ projectId: id, ...tag })))] : [];
    }),
  ] as const;
};

/** Під обгорткою Drizzle шукаємо лише відмову D1, без перевірки SQL і параметрів. */
export const profileWriteConflict = (error: unknown): "account_deleted" | "map_removed" | null => {
  if (!(error instanceof Error)) return null;
  if (error.cause instanceof Error) return profileWriteConflict(error.cause);
  if (error.message.includes("profile_write_deleted")) return "account_deleted";
  if (error.message.includes("profile_write_blocked")) return "map_removed";
  return null;
};

export const saveProfile = async (userId: string, profile: Profile): Promise<Profile> => {
  const db = getDb();
  await db.batch([...await profileSaveStatements(db, userId, profile)]);
  const saved = await getProfile(userId);
  return saved ?? { ...emptyProfile(), ...profile, updatedAt: iso(Date.now()) };
};

export const deleteProfile = async (userId: string) => {
  await getDb().delete(profiles).where(eq(profiles.userId, userId));
  const db = getDb();
  await db.delete(profileTags).where(eq(profileTags.userId, userId));
  await db.delete(projects).where(eq(projects.userId, userId));
};
