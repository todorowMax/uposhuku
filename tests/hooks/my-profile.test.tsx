import { act, cleanup, render, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAccountMenu } from "@/components/account/use-account-menu";
import { MyProfileSync } from "@/components/profile/my-profile-sync";
import { sessionStore } from "@/lib/auth/client";
import { profileEditorStore, profileStore } from "@/lib/profile/client";
import { myProfileRequestStore } from "@/lib/profile/my-profile";
import { emptyProfile, type Profile } from "@/lib/profile/types";
import type * as Telemetry from "@/lib/telemetry/track";

const nav = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({ push: nav.push, back: vi.fn(), replace: vi.fn() }) }));
vi.mock("@/lib/ui/use-layer-history", () => ({ openAfterLayers: (run: () => void) => run(), afterLayerHistory: (run: () => void) => run() }));
vi.mock("@/components/account/notification-settings", () => ({ notificationSettingsStore: { set: vi.fn() } }));
vi.mock("@/lib/telemetry/track", async (original) => ({ ...(await original<typeof Telemetry>()), track: vi.fn() }));

const user = { id: "u1", name: "Олена", email: "olena@example.com", via: "email" } as const;
const profile = (published: boolean): Profile => ({ ...emptyProfile("Олена"), published });

/** Те, що робить людина: відкрила меню акаунта й натиснула пункт профілю. */
const pickProfileItem = () => {
  const menu = renderHook(() => useAccountMenu());
  const item = menu.result.current.find((entry) => entry.id === "profile");
  act(() => item?.run());
};

beforeEach(() => {
  nav.push.mockClear();
  sessionStore.set({ status: "user", user });
  profileEditorStore.set(false);
  myProfileRequestStore.set(false);
});
afterEach(cleanup);

describe("«Мій профіль» у меню акаунта", () => {
  it("опублікований профіль відкриває перегляд, яким його бачать інші, а не редактор", () => {
    profileStore.set({ status: "ready", profile: profile(true) });
    render(<MyProfileSync />);
    pickProfileItem();

    expect(nav.push).toHaveBeenCalledWith("/p/me-u1");
    expect(profileEditorStore.get()).toBe(false);
    expect(myProfileRequestStore.get()).toBe(false);
  });

  it.each([
    ["чернетка чи прихований", profile(false)],
    ["профілю ще немає", null],
  ])("%s: відкриває редактор", (_name, stored) => {
    profileStore.set({ status: "ready", profile: stored });
    render(<MyProfileSync />);
    pickProfileItem();

    expect(profileEditorStore.get()).toBe(true);
    expect(nav.push).not.toHaveBeenCalled();
  });

  it("поки профіль вантажиться, нічого не відкривається; потім перегляд, і лише раз", () => {
    profileStore.set({ status: "loading" });
    const sync = render(<MyProfileSync />);
    pickProfileItem();
    expect(nav.push).not.toHaveBeenCalled();
    expect(profileEditorStore.get()).toBe(false);

    act(() => profileStore.set({ status: "ready", profile: profile(true) }));
    sync.rerender(<MyProfileSync />);
    act(() => profileStore.set({ status: "ready", profile: profile(true) }));

    expect(nav.push).toHaveBeenCalledTimes(1);
  });

  it("прохання гостя чекає на вхід", () => {
    sessionStore.set({ status: "guest" });
    profileStore.set({ status: "loading" });
    render(<MyProfileSync />);
    act(() => myProfileRequestStore.set(true));
    expect(nav.push).not.toHaveBeenCalled();

    act(() => sessionStore.set({ status: "user", user }));
    act(() => profileStore.set({ status: "ready", profile: profile(true) }));

    expect(nav.push).toHaveBeenCalledWith("/p/me-u1");
  });
});
