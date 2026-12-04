"use client";

import { Button } from "@/components/ui/button";

/**
 * Заглушка замість карти, коли браузер не тягне WebGL2. Фон дає серверна
 * заставка (MapSkeleton, у цьому стані статична), панелі навколо працюють.
 */
export const MapUnsupportedNotice = () => {
  return (
    <section role="status" aria-labelledby="map-unsupported-title" className="map-unsupported">
      <h2 id="map-unsupported-title" className="map-unsupported-title">
        Карта потребує WebGL2
      </h2>
      <p className="map-unsupported-text">
        Сайт працює в спрощеному режимі: замість інтерактивної мапи ви бачите статичний макет. Запити, виконавці, чати й вхід доступні як зазвичай.
      </p>
      <p className="map-unsupported-text">Щоб побачити живу мапу, відкрийте Findlyfy у браузері з підтримкою WebGL2:</p>
      <ul className="map-unsupported-list">
        <li>Safari 15 і новіший (iPhone з iOS 15+, Mac) або свіжий Chrome, Firefox чи Edge;</li>
        <li>якщо ви у вбудованому браузері Facebook, Instagram чи Telegram, відкрийте посилання в Safari або Chrome;</li>
        <li>на комп&apos;ютері увімкніть апаратне прискорення в налаштуваннях браузера й оновіть його.</li>
      </ul>
      <Button variant="secondary" onClick={() => window.location.reload()}>
        Спробувати ще раз
      </Button>
    </section>
  );
};
