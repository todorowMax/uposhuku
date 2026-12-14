"use client";

import { useEffect } from "react";
import { sessionStore } from "@/lib/auth/client";
import { profileEditorStore, profileStore } from "@/lib/profile/client";
import { myProfileRequestStore, myProfileStep } from "@/lib/profile/my-profile";
import { useOpenProfile } from "@/lib/profile/navigation";
import { useStore } from "@/lib/store";
import { openAfterLayers } from "@/lib/ui/use-layer-history";

/**
 * Виконує прохання «Мій профіль»: чекає на вхід і профіль, далі відкриває перегляд або редактор (правило в
 * lib/profile/my-profile.ts). Монтується один раз у шаблоні карти.
 */
export const MyProfileSync = () => {
  const requested = useStore(myProfileRequestStore);
  const session = useStore(sessionStore);
  const profile = useStore(profileStore);
  const openProfile = useOpenProfile();
  const userId = session.status === "user" ? session.user.id : null;

  useEffect(() => {
    if (!requested || !userId) return;
    const step = myProfileStep(profile);
    if (step === "wait") return;
    myProfileRequestStore.set(false);
    if (step === "editor") profileEditorStore.set(true);
    // Меню чи панель входу можуть ще закриватися. Чекаємо на завершення оновлення історії шарів.
    else openAfterLayers(() => openProfile(`me-${userId}`));
  }, [requested, userId, profile, openProfile]);

  return null;
};
