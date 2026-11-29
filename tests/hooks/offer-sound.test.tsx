import { afterEach, describe, expect, it, vi } from "vitest";
import { offerSoundEnabled, setOfferSound, subscribeOfferSound } from "@/lib/offer-sound";

afterEach(() => {
  window.localStorage.clear();
  vi.restoreAllMocks();
});

describe("звук відгуків у браузері", () => {
  it("вимкнений типово й зберігається окремо для кожного акаунта", async () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    expect(offerSoundEnabled("buyer")).toBe(false);
    const saved = setOfferSound("buyer", true);
    expect(play).toHaveBeenCalledOnce(); // Викликано до виходу з жесту.
    await expect(saved).resolves.toBe(true);
    expect(offerSoundEnabled("buyer")).toBe(true);
    expect(offerSoundEnabled("someone-else")).toBe(false);

    const notify = vi.fn();
    const unsubscribe = subscribeOfferSound(notify);
    window.dispatchEvent(new StorageEvent("storage"));
    await expect(setOfferSound("buyer", false)).resolves.toBe(true);
    expect(notify).toHaveBeenCalledTimes(2);
    expect(offerSoundEnabled("buyer")).toBe(false);
    unsubscribe();
    window.dispatchEvent(new StorageEvent("storage"));
    expect(notify).toHaveBeenCalledTimes(2);
  });

  it("відмова браузера відтворити зразок залишає звук вимкненим", async () => {
    vi.spyOn(HTMLMediaElement.prototype, "play").mockRejectedValue(new DOMException("Blocked", "NotAllowedError"));
    await expect(setOfferSound("buyer", true)).resolves.toBe(false);
    expect(offerSoundEnabled("buyer")).toBe(false);
  });
});
