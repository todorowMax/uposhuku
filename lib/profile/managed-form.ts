import { MANAGED_TIERS } from "./managed";
import { PROFILE_LIMITS, type Profile } from "./types";
import { parseProfile } from "./validate";

const field = (form: FormData, name: string) => {
  const raw = form.get(name);
  return typeof raw === "string" ? raw.trim() : "";
};

export const parseManagedForm = (form: FormData, previous?: Profile | null) => {
  const tier = MANAGED_TIERS.find((option) => String(option) === field(form, "tier"));
  if (tier === undefined) return "Виберіть розмір позначки на карті.";
  if (!field(form, "name")) return "Вкажіть назву профілю.";
  const works = Array.from({ length: PROFILE_LIMITS.works }, (_, i) => ({
    ...previous?.works[i],
    id: `work-${i}`,
    title: field(form, `work-title-${i}`),
    description: field(form, `work-description-${i}`),
    url: field(form, `work-url-${i}`),
  })).filter((work) => work.title || work.description || work.url);
  const cityId = field(form, "cityId");
  const profile = parseProfile({
    ...previous,
    name: field(form, "name"),
    cityId,
    location: previous?.cityId === cityId ? previous.location : null,
    specialty: field(form, "specialty"),
    bio: field(form, "bio"),
    published: field(form, "visibility") === "published",
    works,
  });
  return typeof profile === "string" ? profile : { profile, tier };
};
