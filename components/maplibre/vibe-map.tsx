"use client";

import dynamic from "next/dynamic";
import { useEffect, useSyncExternalStore } from "react";
import { MapUnsupportedNotice } from "@/components/map/map-unsupported-notice";
import { getMapSupport, probeMapSupport, subscribeMapSupport } from "@/lib/map/map-unsupported";

/*
 * MapLibre звертається до window вже під час імпорту, тож сцену вантажимо
 * тільки в браузері. До того видно серверну заставку (MapSkeleton).
 */
const MapLibreScene = dynamic(() => import("./maplibre-scene"), { ssr: false });

export function VibeMap() {
  const support = useSyncExternalStore(subscribeMapSupport, getMapSupport, () => "pending" as const);
  // Спершу перевіряємо WebGL2: без нього чанк сцени навіть не вантажимо.
  useEffect(() => {
    probeMapSupport();
  }, []);
  if (support === "unsupported") return <MapUnsupportedNotice />;
  return support === "ok" ? <MapLibreScene /> : null;
}
