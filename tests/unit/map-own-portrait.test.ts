import { afterEach, expect, it, vi } from "vitest";
import { sessionStore } from "@/lib/auth/client";
import { getPerformers } from "@/lib/map/performers";
import { NO_PORTRAIT } from "@/lib/map/portrait";
import { forgetProfile, profileStore, syncMyMarker } from "@/lib/profile/client";
import { emptyProfile } from "@/lib/profile/types";

const user = { id: "self", name: "Олена", email: "olena@example.test", via: "email" } as const;

afterEach(() => {
  forgetProfile();
  sessionStore.set({ status: "guest" });
  vi.unstubAllGlobals();
});

it("пізнє декодування не повертає знятий локальний маркер", async () => {
  let finishPhoto!: () => void;
  const decoded = new Promise<void>((resolve) => { finishPhoto = resolve; });
  const imageDecode = vi.fn(() => decoded);
  vi.stubGlobal("Image", class {
    src = "";
    decode = imageDecode;
  });
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ placement: { tier: 2 } })));
  sessionStore.set({ status: "user", user });
  profileStore.set({
    status: "ready",
    profile: { ...emptyProfile("Олена"), cityId: "kyiv", published: true, photo: "/photos/own-slow.jpg" },
  });

  const inFlight = syncMyMarker();
  await vi.waitFor(() => expect(imageDecode).toHaveBeenCalledTimes(1));
  const whileDecoding = getPerformers().map(({ id, avatarIndex }) => [id, avatarIndex]);
  profileStore.set({ status: "ready", profile: null });
  await syncMyMarker();
  finishPhoto();
  await inFlight;
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(getPerformers()).toEqual([]);
  expect(whileDecoding).toEqual([["me-self", NO_PORTRAIT]]);
});
