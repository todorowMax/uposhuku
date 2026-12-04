// /api/profile — профіль виконавця поточної людини.
// GET — свій профіль або {profile: null}; PUT — зберегти (чернетку або
// опублікувати); DELETE — видалити профіль і зняти з карти.
// D1: profiles, projects, profile_tags. Фото поки data URL, потім R2.

import { problem, readJson } from "@/lib/api/problem";
import { isMapBlocked } from "@/lib/server/map-removal-repo";
import { deleteProfile, getProfile, profileWriteConflict, saveProfile } from "@/lib/server/profile-repo";
import { pushGlobal } from "@/lib/server/realtime";
import { deleteByUrl, keyFromUrl, putPhotoFromDataUrl } from "@/lib/server/uploads";
import { parseProfile } from "@/lib/profile/validate";
import { EVENTS } from "@/lib/telemetry/events";
import { serverEvent } from "@/lib/telemetry/log";
import { route } from "@/lib/server/route";

const MAP_REMOVED = "Розміщення знято модерацією. Напишіть у підтримку.";
/** Нові картинки робіт у R2 (адреса пишеться в роботу); при відмові прибирає вже покладені й повертає текст. */
const storeWorkImages = async (userId: string, works: { image: string }[]): Promise<string[] | string> => {
  const uploaded: string[] = [];
  const fail = async (message: string) => {
    await Promise.all(uploaded.map((url) => deleteByUrl(url, userId).catch(() => undefined)));
    return message;
  };
  for (const work of works) {
    if (work.image.startsWith("data:")) {
      const stored = await putPhotoFromDataUrl(userId, work.image);
      if (typeof stored === "string") return fail(`Картинка роботи: ${stored}`);
      work.image = stored.url;
      uploaded.push(stored.url);
    } else if (work.image && !keyFromUrl(work.image, userId)) {
      return fail("Картинку роботи не знайдено. Завантажте її ще раз.");
    }
  }
  return uploaded;
};

/** Картинки робіт, яких у профілі більше немає (замінені чи робота видалена), прибираємо з R2. */
const dropStaleWorkImages = async (userId: string, before: { image: string }[], after: { image: string }[]) => {
  const kept = new Set(after.map((work) => work.image));
  const stale = before.map((work) => work.image).filter((url) => url && !kept.has(url));
  await Promise.all(stale.map((url) => deleteByUrl(url, userId).catch(() => undefined)));
};

const writeConflict = (code: "account_deleted" | "map_removed") =>
  problem(409, "Профіль не збережено", code === "map_removed" ? MAP_REMOVED : "Цей акаунт уже видалено.", "about:blank", code);

export const GET = route({ auth: "user" }, async ({ user }) => {
  return Response.json({ profile: await getProfile(user.id) }, { headers: { "cache-control": "no-store" } });
});

export const PUT = route({ auth: "user", rate: "profileSave" }, async ({ request, user }) => {
  const profile = parseProfile(await readJson(request));
  if (typeof profile === "string") return problem(400, "Профіль не збережено", profile);
  // Знятий модерацією не публікується, поки блок не знято; чернетку зберегти можна.
  if (profile.published && (await isMapBlocked(user.id))) return problem(403, "Профіль не збережено", MAP_REMOVED, "about:blank", "map_removed");
  const previous = await getProfile(user.id);
  // Нове фото приходить data URL: кладемо в R2, у профілі лишається адреса. Свою адресу
  // залишаємо як є, чужу відкидаємо.
  const uploadPhoto = profile.photo.startsWith("data:");
  if (uploadPhoto) {
    const stored = await putPhotoFromDataUrl(user.id, profile.photo);
    if (typeof stored === "string") return problem(400, "Профіль не збережено", stored);
    profile.photo = stored.url;
  } else if (profile.photo && !keyFromUrl(profile.photo, user.id)) {
    return problem(400, "Профіль не збережено", "Фото не знайдено. Завантажте його ще раз.");
  }
  // Картинки робіт: нові data URL кладемо в R2, свої адреси лишаємо, чужі відкидаємо.
  const images = await storeWorkImages(user.id, profile.works);
  if (typeof images === "string") return problem(400, "Профіль не збережено", images);
  const uploadedImages = images;
  const dropUploaded = () => Promise.all(uploadedImages.map((url) => deleteByUrl(url, user.id).catch(() => undefined)));
  const saved = await saveProfile(user.id, profile).catch((error: unknown) => {
    const conflict = profileWriteConflict(error);
    if (!conflict) throw error;
    return conflict;
  });
  if (typeof saved === "string") {
    if (uploadPhoto) await deleteByUrl(profile.photo, user.id).catch(() => undefined);
    await dropUploaded();
    return writeConflict(saved);
  }
  serverEvent(EVENTS.profileSaved, { published: saved.published, tags: saved.tags.length, manual_tags: saved.manualTags.length, works: saved.works.length, has_location: Boolean(saved.location) }, user.id, "/api/profile");
  // Уперше опублікований: до цього профіль був чернеткою чи його не було.
  if (saved.published && !previous?.published) serverEvent(EVENTS.profilePublished, undefined, user.id, "/api/profile");
  // Попереднє фото більше не потрібне: прибираємо з R2, щоб не копити сміття.
  if (previous?.photo && previous.photo !== saved.photo) await deleteByUrl(previous.photo, user.id);
  await dropStaleWorkImages(user.id, previous?.works ?? [], saved.works);
  pushGlobal({ t: "map" });
  return Response.json({ profile: saved });
});

export const DELETE = route({ auth: "user" }, async ({ user }) => {
  await deleteProfile(user.id);
  pushGlobal({ t: "map" });
  return new Response(null, { status: 204 });
});
