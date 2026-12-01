"use client";

// components/maplibre/use-responding-performers.ts
//
// Хто відгукнувся на активний запит, але не стоїть на карті (без оплаченого розміщення): на час запиту показуємо
// його біля міста. Відгук приходить із фото, а маркер малюється за номером портрета, тож людина зʼявляється, щойно
// фото прочитане (lib/map/portrait.ts).

import { useEffect, useMemo, useState } from "react";
import { CITIES } from "@/lib/map/cities";
import { NO_PORTRAIT, withPortrait } from "@/lib/map/portrait";
import type { Performer, PlacementTier } from "@/lib/map/types";
import type { OfferResponse, PublishedRequest } from "@/lib/requests/types";

export namespace RespondingPerformersTypes {
  export type Input = {
    performers: Performer[];
    activeRequest: Pick<PublishedRequest, "id" | "status"> | null | undefined;
    offers: { requestId: string | null; responses: OfferResponse[] };
  };
}

export const useRespondingPerformers = ({ performers, activeRequest, offers }: RespondingPerformersTypes.Input): Performer[] => {
  const requestId = activeRequest?.status === "open" ? activeRequest.id : null;
  const responders = useMemo(() => {
    if (!requestId || offers.requestId !== requestId) return [];
    const existing = new Set(performers.map((performer) => performer.id));
    return offers.responses.flatMap((response): Performer[] => {
      if (existing.has(response.performerId)) return [];
      const city = CITIES.find((item) => item.name === response.cityName);
      if (!city) return [];
      return [{
        id: response.performerId,
        cityId: city.id,
        lat: city.lat,
        lng: city.lng,
        online: false,
        tier: Math.max(1, Math.min(6, response.tier)) as PlacementTier,
        tags: [],
        bio: "",
        works: [],
        photo: response.photo,
        avatarIndex: NO_PORTRAIT,
        name: response.name,
        specialty: response.specialty,
      }];
    });
  }, [requestId, offers, performers]);

  const [ready, setReady] = useState<Performer[]>([]);
  useEffect(() => {
    if (!responders.length) return;
    let cancelled = false;
    void Promise.all(responders.map(withPortrait)).then((next) => {
      if (!cancelled) setReady(next);
    });
    return () => {
      cancelled = true;
    };
  }, [responders]);

  // Поки нові фото читаються, тримаємо тих, хто вже готовий і досі серед відгуків: маркери не блимають.
  return useMemo(() => ready.filter((person) => responders.some((responder) => responder.id === person.id)), [ready, responders]);
};
