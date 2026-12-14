// lib/profile/client.ts
//
// Профіль виконавця в браузері: відкритий редактор, збережений профіль,
// виклики /api/profile. Опублікований профіль з'являється на карті лише після
// оплати розміщення (lib/map/performers.ts).

import { ApiError, problemError, sessionStore } from "@/lib/auth/client";
import { setMyPerformer, updateMyPerformer } from "@/lib/map/performers";
import { forgetPlacement, loadPlacement } from "@/lib/placement/client";
import { NO_PORTRAIT, withAvailablePortrait, withPortrait } from "@/lib/map/portrait";
import { createStore } from "@/lib/store";
import { profileToPerformer } from "./to-performer";
import type { Profile } from "./types";

export type ProfileState = { status: "loading" } | { status: "ready"; profile: Profile | null };
export const profileStore = createStore<ProfileState>({ status: "loading" });

/** Редактор профілю відкритий. */
export const profileEditorStore = createStore(false);
/** Просять карту показати щойно опублікованого виконавця. */
export const justPublishedStore = createStore<{ id: string; at: number } | null>(null);

const call = async <T,>(input: string, init?: RequestInit): Promise<T> => {
  let response: Response;
  try {
    response = await fetch(input, {
      ...init,
      headers: init?.body ? { "content-type": "application/json", ...init.headers } : init?.headers,
    });
  } catch {
    throw new ApiError("Немає зв'язку. Перевірте інтернет і спробуйте ще раз.");
  }
  if (response.status === 204) return undefined as T;
  const data = (await response.json().catch(() => null)) as (T & { detail?: string; title?: string; code?: string }) | null;
  if (!response.ok) throw problemError(data);
  return data as T;
};

let markerVersion = 0;

/**
 * Маркер на карті потребує опублікованого профілю й рівня розміщення від 2.
 */
export const syncMyMarker = async () => {
  const version = ++markerVersion;
  const session = sessionStore.get();
  const state = profileStore.get();
  const profile = state.status === "ready" ? state.profile : null;
  if (!profile || !profile.published || session.status !== "user") {
    setMyPerformer(null);
    return null;
  }
  // Рівень рахує сервер і він змінюється, коли інші платять: беремо свіжий.
  const isCurrent = () => {
    const current = sessionStore.get();
    return version === markerVersion && state === profileStore.get() && current.status === "user" && current.user.id === session.user.id;
  };
  const placement = await loadPlacement();
  if (!isCurrent()) return null;
  if (!placement || placement.tier < 2) {
    setMyPerformer(null);
    return null;
  }
  const draft = profileToPerformer(profile, session.user.id, NO_PORTRAIT, placement.tier);
  const performer = draft && withAvailablePortrait(draft);
  setMyPerformer(performer);
  if (performer?.avatarIndex === NO_PORTRAIT) {
    void withPortrait(performer).then(({ avatarIndex }) => {
      if (avatarIndex !== NO_PORTRAIT && isCurrent()) updateMyPerformer({ avatarIndex });
    });
  }
  return performer;
};

export const loadMyProfile = async () => {
  const session = sessionStore.get();
  if (session.status !== "user") return;
  const isCurrentSession = () => {
    const current = sessionStore.get();
    return current.status === "user" && current.user.id === session.user.id;
  };
  try {
    const { profile } = await call<{ profile: Profile | null }>("/api/profile");
    if (!isCurrentSession()) return;
    profileStore.set({ status: "ready", profile });
    await syncMyMarker();
  } catch {
    if (isCurrentSession() && profileStore.get().status === "loading") profileStore.set({ status: "ready", profile: null });
  }
};

/** Зберегти чернетку або опублікувати. Маркер з’явиться, якщо діє розміщення. */
export const saveMyProfile = async (profile: Profile) => {
  const { profile: saved } = await call<{ profile: Profile }>("/api/profile", { method: "PUT", body: JSON.stringify(profile) });
  profileStore.set({ status: "ready", profile: saved });
  const performer = await syncMyMarker();
  if (performer) justPublishedStore.set({ id: performer.id, at: Date.now() });
  return saved;
};

export const removeMyProfile = async () => {
  await call<void>("/api/profile", { method: "DELETE" });
  profileStore.set({ status: "ready", profile: null });
  setMyPerformer(null);
};

/** Вихід з акаунта: профіль з карти зникає. */
export const forgetProfile = () => {
  forgetPlacement();
  profileStore.set({ status: "loading" });
  setMyPerformer(null);
  profileEditorStore.set(false);
};
