"use server";

import { notFound, redirect } from "next/navigation";
import { parseManagedForm } from "@/lib/profile/managed-form";
import { getAdmin } from "@/lib/server/admin";
import { createManagedPerformer, getManagedPerformer, saveManagedPerformer } from "@/lib/server/managed-performer-repo";
import { rateLimited } from "@/lib/server/rate-limit";
import { pushGlobal } from "@/lib/server/realtime";

export const saveTeamProfile = async (userId: string | null, _previous: string | null, form: FormData) => {
  const admin = await getAdmin();
  if (!admin) notFound();
  if (await rateLimited("adminDecision", admin.id)) return "Забагато спроб. Спробуйте пізніше.";
  const existing = userId ? await getManagedPerformer(userId) : null;
  if (userId && !existing) notFound();
  const parsed = parseManagedForm(form, existing?.profile);
  if (typeof parsed === "string") return parsed;
  const { profile, tier } = parsed;
  let savedId = userId;
  if (savedId) {
    if (!(await saveManagedPerformer(savedId, profile, tier))) notFound();
  } else {
    try {
      savedId = await createManagedPerformer(profile, tier);
    } catch (error) {
      if (String(error).includes("managed_performers_limit")) return "Досягнуто ліміту профілів команди.";
      throw error;
    }
  }
  pushGlobal({ t: "map" });
  redirect(`/admin/team?edit=${encodeURIComponent(savedId)}&saved=1`);
};
