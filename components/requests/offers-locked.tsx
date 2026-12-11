// components/requests/offers-locked.tsx
//
// Заглушки відгуків для замовника без номера: стільки карток, скільки відгуків, але з порожніх смуг (без імені, ціни й тексту:
// у розмітці нічого розмивати не доведеться). Без кнопок і без фокусу; живих даних тут немає, тому знімання розмиття
// у інструментах розробника нічого не покаже.

import { PhoneNeeded } from "@/components/phone/phone-needed";

export namespace OffersLockedTypes {
  export interface Props {
    count: number;
  }
}

/** Скільки заглушок малюємо: більше трьох не додають інформації, лічильник у заголовку точний. */
const MAX_GHOSTS = 3;

export const OffersLocked = ({ count }: OffersLockedTypes.Props) => {
  const ghosts = Math.min(count, MAX_GHOSTS);
  return (
    <div className="offers-locked">
      {ghosts > 0 && (
        <ul aria-hidden className="offers-list offers-ghosts" inert>
          {Array.from({ length: ghosts }, (_, index) => (
            <li key={index} className="offer-card offer-ghost">
              <span className="offer-ghost-avatar" />
              <span className="offer-ghost-bar offer-ghost-bar-wide" />
              <span className="offer-ghost-bar" />
              <span className="offer-ghost-bar offer-ghost-bar-short" />
            </li>
          ))}
        </ul>
      )}
      <PhoneNeeded
        title={count > 0 ? "Підтвердіть номер, щоб побачити відгуки" : "Підтвердіть номер, щоб бачити відгуки, коли вони з’являться"}
        action="request.responses.read"
        className="offers-locked-cta"
      />
    </div>
  );
};
