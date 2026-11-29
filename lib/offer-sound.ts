const soundKey = (userId: string) => `findlyfy:offer-sound:${userId}`;
const CHANGED = "findlyfy:offer-sound-changed";
let player: HTMLAudioElement | undefined;

export const offerSoundEnabled = (userId: string): boolean => {
  try {
    return window.localStorage.getItem(soundKey(userId)) === "on";
  } catch {
    return false;
  }
};

export const subscribeOfferSound = (notify: () => void): (() => void) => {
  window.addEventListener(CHANGED, notify);
  window.addEventListener("storage", notify);
  return () => {
    window.removeEventListener(CHANGED, notify);
    window.removeEventListener("storage", notify);
  };
};

const play = async () => {
  if (!player) {
    player = new Audio();
    player.preload = "none";
    player.src = "/sounds/offer.mp3";
  }
  player.currentTime = 0;
  await player.play();
};

export const playOfferSound = (): void => {
  void play().catch(() => {
    // Браузер може блокувати звук у вкладці без взаємодії.
  });
};

export const setOfferSound = async (userId: string, enabled: boolean): Promise<boolean> => {
  try {
    // Викликаємо play() відразу в жесті користувача, перш ніж чекати результат.
    if (enabled) await play();
    const key = soundKey(userId);
    if (enabled) window.localStorage.setItem(key, "on");
    else window.localStorage.removeItem(key);
    window.dispatchEvent(new Event(CHANGED));
    return true;
  } catch {
    return false;
  }
};
