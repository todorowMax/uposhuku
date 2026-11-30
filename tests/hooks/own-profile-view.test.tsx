import { act, cleanup, render, renderHook, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProfilePageView } from "@/components/profile-page/profile-page-view";
import { useProfileView } from "@/components/profile/use-profile-view";
import { sessionStore } from "@/lib/auth/client";
import type { Performer } from "@/lib/map/types";
import { profileStore } from "@/lib/profile/client";
import type { PublicProfile } from "@/lib/profile/public";
import { emptyProfile, type Profile } from "@/lib/profile/types";
import { useDialogSync } from "@/lib/requests/direct-chat";
import { track } from "@/lib/telemetry/track";
import type * as Telemetry from "@/lib/telemetry/track";

vi.mock("next/navigation", () => ({ usePathname: () => "/p/me-u1", useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }) }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a> }));
vi.mock("@/components/chat/inbox/inbox-store", () => ({ inboxOpenStore: { set: vi.fn() } }));
vi.mock("@/lib/requests/direct-chat", () => ({ useDialog: () => null, useDialogSync: vi.fn(), savePending: vi.fn(), sendFirstMessage: vi.fn() }));
vi.mock("@/lib/reviews/client", () => ({ fetchReviews: () => Promise.resolve({ reviews: [], average: null }) }));
vi.mock("@/lib/telemetry/track", async (original) => ({ ...(await original<typeof Telemetry>()), track: vi.fn() }));

const user = { id: "u1", name: "Олена", email: "olena@example.com", via: "email" } as const;

/** Те, що прийшло з сервера разом зі сторінкою: ще до правки в редакторі. */
const fromServer: Performer = {
  id: "me-u1",
  cityId: "lviv",
  lat: 49.8,
  lng: 24,
  online: true,
  tier: 1,
  avatarIndex: 0,
  name: "Олена",
  specialty: "Стара спеціальність",
  tags: ["landing"],
  bio: "Старий опис",
  works: [],
  stats: { months: 8, orders: 7, rating: 4.8, reviews: 3, verifiedReviews: 2 },
};

const saved: Profile = { ...emptyProfile("Олена Коваль"), cityId: "lviv", specialty: "Веброзробниця", bio: "Новий опис", tags: ["website"], published: true };

beforeEach(() => {
  vi.mocked(useDialogSync).mockClear();
  vi.mocked(track).mockClear();
  sessionStore.set({ status: "user", user });
  profileStore.set({ status: "ready", profile: saved });
});
afterEach(cleanup);

const view = (id: string, initial: Performer) => renderHook(() => useProfileView(id, initial, {}));

describe("свій профіль на повному екрані", () => {
  it("показує щойно збережені поля, а цифри лишає з сервера", async () => {
    const { result } = view("me-u1", fromServer);

    expect(result.current.performer).toMatchObject({ mine: true, name: "Олена Коваль", specialty: "Веброзробниця", bio: "Новий опис", tags: ["website"] });
    expect(result.current.stats).toMatchObject({ months: 8, orders: 7, verifiedReviews: 2 });
    expect(result.current.hidden).toBe(false);
    await waitFor(() => expect(result.current.reviews).not.toBeNull());
  });

  it("не шукає розмову із собою й не рахує власний перегляд", async () => {
    const { result } = view("me-u1", fromServer);

    expect(vi.mocked(useDialogSync).mock.calls.every(([, active]) => active === false)).toBe(true);
    expect(track).not.toHaveBeenCalled();
    await waitFor(() => expect(result.current.reviews).not.toBeNull());
  });

  it("приховали з редактора поверх екрана: позначає, що замовники профіль не бачать", async () => {
    const { result } = view("me-u1", fromServer);
    act(() => profileStore.set({ status: "ready", profile: { ...saved, published: false } }));

    expect(result.current.hidden).toBe(true);
    await waitFor(() => expect(result.current.reviews).not.toBeNull());
  });

  it("чужий профіль від мого збереженого не змінюється", async () => {
    const { result } = view("me-u2", { ...fromServer, id: "me-u2" });

    expect(result.current.performer).toMatchObject({ mine: false, name: "Олена", bio: "Старий опис" });
    expect(vi.mocked(useDialogSync)).toHaveBeenCalledWith("me-u2", true);
    expect(track).toHaveBeenCalled();
    await waitFor(() => expect(result.current.reviews).not.toBeNull());
  });
});

const page: PublicProfile = {
  id: "me-u1",
  name: "Олена",
  specialty: "Веброзробниця",
  cityId: "lviv",
  city: "Львів",
  bio: "",
  tags: [],
  works: [],
  photoUrl: null,
  stats: fromServer.stats as PublicProfile["stats"],
  reviews: [],
  average: null,
  verifiedRating: null,
};

describe("серверна сторінка /p/<id>", () => {
  it("власнику замість «Описати задачу» дає редагування", () => {
    render(<ProfilePageView profile={page} mine />);

    expect(screen.queryByRole("link", { name: "Описати задачу на карті" })).toBeNull();
    expect(screen.getByRole("link", { name: "Редагувати профіль" }).getAttribute("href")).toBe("/?open=edit-profile");
  });

  it("решті лишає «Описати задачу»", () => {
    render(<ProfilePageView profile={page} />);

    expect(screen.getByRole("link", { name: "Описати задачу на карті" }).getAttribute("href")).toBe("/?open=performer%3Ame-u1");
    expect(screen.queryByRole("link", { name: "Редагувати профіль" })).toBeNull();
  });
});
