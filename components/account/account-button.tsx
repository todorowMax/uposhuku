"use client";

import dynamic from "next/dynamic";
import { useEffect } from "react";
import { Code2, MapPinned, UserRound } from "@/components/icons";
import { FirstSteps } from "@/components/first-steps/lazy-first-steps";
import { useFirstStepsAvailability } from "@/components/map/use-first-steps-availability";
import { Button } from "@/components/ui/button";
import { LegendButton } from "@/components/map/legend";
import { authFlowStore, loadSession, sessionStore } from "@/lib/auth/client";
import { useStore } from "@/lib/store";
import { placementOpenStore, placementStore } from "@/lib/placement/client";
import { isPromoted } from "@/lib/placement/tiers";
import { profileEditorStore, profileStore } from "@/lib/profile/client";
import { openMyProfile } from "@/lib/profile/my-profile";
import { trackPerformerCtaClicked } from "@/lib/telemetry/first-visit";
import { initialOf } from "@/lib/profile/letter-avatar";

const AccountMenu = dynamic(() => import("./account-menu").then((module) => module.AccountMenu), {
  ssr: false,
  loading: () => <span aria-hidden className="size-12" />,
});

/**
 * Акаунт по центру знизу, щоб угорі лишалось лише поле запиту.
 * Гість бачить «Увійти»; після входу — кружечок з першою літерою й меню
 * вгору: мої запити, стати виконавцем, вийти. Поруч — скільки виконавців
 * під запит; на телефоні цю плашку ховаємо: те саме число є в чипі «Усі».
 */
export const AccountButton = () => {
  const session = useStore(sessionStore);
  const profileState = useStore(profileStore);
  const placement = useStore(placementStore);
  const showFirstSteps = useFirstStepsAvailability();

  useEffect(() => {
    void loadSession();
  }, []);

  // Повернулися з Google, куди йшли по профіль виконавця: відкриваємо його (чернетку редактором).
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("auth") !== "performer") return;
    url.searchParams.delete("auth");
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
    openMyProfile();
  }, []);

  if (session.status === "loading") {
    return (
      <div className="account-slot account-slot-guest">
        <span aria-hidden className="size-12" />
        <LegendButton />
      </div>
    );
  }

  if (session.status === "guest") {
    return (
      <div className="account-slot account-slot-guest">
        <Button variant="bare" aria-label="Увійти" onClick={() => authFlowStore.set({ mode: "login" })} className="account-login">
          <UserRound className="size-4" />
          <span>Увійти</span>
        </Button>
        <div className="relative flex shrink-0">
          <Button
            variant="bare"
            onClick={() => {
              trackPerformerCtaClicked({ from: "guest" });
              authFlowStore.set({ mode: "performer" });
            }}
            className="account-login account-performer"
          >
            <MapPinned className="size-4" />
            <span className="account-performer-short">На карту</span>
            <span className="account-performer-full">Зʼявитися на карті</span>
          </Button>
          {showFirstSteps && <FirstSteps audience="performer" />}
        </div>
        <LegendButton />
      </div>
    );
  }

  const { user } = session;
  const initial = initialOf(user.name || user.email);
  const profile = profileState.status === "ready" ? profileState.profile : null;
  const canEditProfile = profileState.status === "ready" && !profile?.published;
  const canPlaceProfile = profile?.published && placement !== null && !isPromoted(placement.tier);
  const label = profile ? "Дописати профіль" : "Створити профіль";
  return (
    <div className="account-slot">
      <AccountMenu initial={initial} photo={profile?.photo.startsWith("/api/uploads/") ? profile.photo : (user.avatar ?? undefined)} name={user.name} email={user.email} />
      {(canEditProfile || canPlaceProfile) && (
        <div className="relative flex shrink-0">
          <Button
            variant="bare"
            onClick={() => {
              if (canPlaceProfile) {
                placementOpenStore.set(true);
                return;
              }
              trackPerformerCtaClicked({ from: "banner" });
              profileEditorStore.set(true);
            }}
            className="account-login account-performer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-ink max-sm:max-w-24 max-sm:leading-tight max-sm:whitespace-normal"
          >
            {canPlaceProfile ? (
              <>
                <MapPinned aria-hidden className="size-4 max-sm:hidden" />
                <span className="account-performer-short">На карту</span>
                <span className="account-performer-full">Стати на карту</span>
              </>
            ) : (
              <>
                <Code2 aria-hidden className="size-4 max-sm:hidden" />
                {label}
              </>
            )}
          </Button>
          {canEditProfile && showFirstSteps && <FirstSteps audience="performer" />}
        </div>
      )}
      <LegendButton />
    </div>
  );
};
