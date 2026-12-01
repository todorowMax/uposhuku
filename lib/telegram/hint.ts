// lib/telegram/hint.ts
//
// Памʼять підказки про Telegram для акаунта в цьому браузері: «pending» ще показуємо, «dismissed» більше ніколи.
// Сховище може бути вимкнене: тоді підказка живе лише до перезавантаження.

export type TelegramHintState = "pending" | "dismissed";

const key = (userId: string) => `vm:telegram-hint:${userId}`;

export const readHint = (userId: string): TelegramHintState | null => {
  try {
    const value = window.localStorage.getItem(key(userId));
    return value === "pending" || value === "dismissed" ? value : null;
  } catch {
    return null;
  }
};

export const writeHint = (userId: string, state: TelegramHintState): void => {
  try {
    window.localStorage.setItem(key(userId), state);
  } catch {
    // Приватне вікно чи заборонене сховище.
  }
};

/** Чи завантажувати підказку: акаунт щойно створений або її ще не закрили. Закриту вирішує сама підказка. */
export const wantsHint = (user: { id: string; isNew?: boolean }): boolean => Boolean(user.isNew) || readHint(user.id) === "pending";
