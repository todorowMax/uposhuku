"use client";

import { startTransition, useActionState } from "react";
import { saveTeamProfile } from "@/app/admin/team/actions";
import { TeamPortfolioFields } from "@/components/admin/team-portfolio-fields";
import { Button } from "@/components/ui/button";
import { CheckboxField } from "@/components/ui/checkbox";
import { Field, Input, Textarea } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CITIES } from "@/lib/map/cities";
import { TIER_NAMES, TIER_PX } from "@/lib/placement/tiers";
import { MANAGED_TIERS } from "@/lib/profile/managed";
import { PROFILE_LIMITS, type Profile } from "@/lib/profile/types";

export namespace TeamProfileFormTypes {
  export type Props = {
    userId: string | null;
    tier?: number;
    profile?: Profile | null;
  };
}

export const TeamProfileForm = ({ userId, tier = 2, profile }: TeamProfileFormTypes.Props) => {
  const [error, submit, pending] = useActionState(saveTeamProfile.bind(null, userId), null);
  return (
    <form
      action={submit}
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (pending) return;
        const values = new FormData(event.currentTarget);
        startTransition(() => submit(values));
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Назва профілю" htmlFor="team-name" required>
          <Input id="team-name" name="name" required maxLength={PROFILE_LIMITS.name} defaultValue={profile?.name} />
        </Field>
        <Field label="Спеціальність" htmlFor="team-specialty">
          <Input id="team-specialty" name="specialty" maxLength={PROFILE_LIMITS.specialty} defaultValue={profile?.specialty} />
        </Field>
        <Field label="Місто" htmlFor="team-city">
          <Select name="cityId" defaultValue={profile?.cityId || undefined}>
            <SelectTrigger id="team-city" className="w-full"><SelectValue placeholder="Вибрати місто" /></SelectTrigger>
            <SelectContent>
              {CITIES.map(({ id, name }) => <SelectItem key={id} value={id}>{name}</SelectItem>)}
            </SelectContent>
          </Select>
        </Field>
        <Field label="Розмір позначки на карті" htmlFor="team-tier">
          <Select name="tier" defaultValue={String(tier)}>
            <SelectTrigger id="team-tier" className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent>
              {MANAGED_TIERS.map((value) => <SelectItem key={value} value={String(value)}>{TIER_NAMES[value]} ({TIER_PX[value - 1]} px)</SelectItem>)}
            </SelectContent>
          </Select>
        </Field>
      </div>
      <Field label="Опис послуг" htmlFor="team-bio" hint="Для публікації додайте місто, спеціальність і достатньо опису для двох тегів.">
        <Textarea id="team-bio" name="bio" defaultValue={profile?.bio} maxLength={PROFILE_LIMITS.bio} />
      </Field>
      <TeamPortfolioFields works={profile?.works ?? []} />
      <CheckboxField id="team-published" name="visibility" value="published" defaultChecked={profile?.published} label="Показувати профіль на карті" />
      {error && <p className="auth-error" role="alert">{error}</p>}
      <Button type="submit" className="justify-self-start" disabled={pending}>
        {pending ? "Збереження…" : userId ? "Зберегти зміни" : "Створити профіль"}
      </Button>
    </form>
  );
};
