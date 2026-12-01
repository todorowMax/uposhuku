// lib/profile/my-profile.ts
//
// «Мій профіль»: що відкрити людині, яка заходить у свій профіль. Опублікований показуємо так, як його бачать інші
// (вікно /p/me-<id>, звідти «Редагувати профіль»). Чернетку, прихований і ще не створений відкриваємо редактором:
// інші їх не бачать, а в редакторі видно, чого бракує. Перехід виконує components/profile/my-profile-sync.tsx.

import type { ProfileState } from "@/lib/profile/client";
import { createStore } from "@/lib/store";

/** Людина попросила свій профіль; прапорець чекає, поки профіль завантажиться (після входу це не одразу). */
export const myProfileRequestStore = createStore(false);

export const openMyProfile = () => myProfileRequestStore.set(true);

export type MyProfileStep = "wait" | "view" | "editor";

export const myProfileStep = (state: ProfileState): MyProfileStep => {
  if (state.status === "loading") return "wait";
  return state.profile?.published ? "view" : "editor";
};
