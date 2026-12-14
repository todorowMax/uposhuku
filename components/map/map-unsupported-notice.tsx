"use client";

import { Button } from "@/components/ui/button";
import { openSpecialistList, useCanOpenSpecialistList } from "@/lib/map/specialist-list";

export const MapUnsupportedNotice = () => {
  const canOpen = useCanOpenSpecialistList();
  return (
    <section role="status" aria-labelledby="map-unsupported-title" className="map-unsupported">
      <h2 id="map-unsupported-title" className="text-lg font-semibold">Карта недоступна</h2>
      <p className="text-sm">Пошук працює. Щоб побачити карту, відкрийте сайт у браузері з WebGL2.</p>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={() => window.location.reload()}>Повторити</Button>
        {canOpen && (
          <Button onClick={(event) => openSpecialistList(event.currentTarget)}>Переглянути список</Button>
        )}
      </div>
    </section>
  );
};
