"use client";

import dynamic from "next/dynamic";
import { useEffect, useSyncExternalStore } from "react";
import { MapUnsupportedNotice } from "@/components/map/map-unsupported-notice";
import { trackMapFallback } from "@/lib/telemetry/first-visit";
import { getMapSupport, markMapUnsupported, probeMapSupport, subscribeMapSupport } from "@/lib/map/map-unsupported";

/*
 * MapLibre звертається до window вже під час імпорту, тож сцену вантажимо
 * тільки в браузері. До того видно серверну заставку (MapSkeleton).
 */
const MapLibreScene = dynamic(() => import("./maplibre-scene").catch(() => {
  markMapUnsupported("init-failed");
  return () => null;
}), { ssr: false });

const MAP_WAIT_MS = 8000;

export const VibeMap = () => {
  const support = useSyncExternalStore(subscribeMapSupport, getMapSupport, () => "pending" as const);
  // Спершу перевіряємо WebGL2: без нього чанк сцени навіть не вантажимо.
  useEffect(() => {
    probeMapSupport();
  }, []);
  useEffect(() => {
    if (support !== "ok") return;
    const timer = window.setTimeout(() => {
      if (!document.documentElement.dataset.mapReady) trackMapFallback("timeout");
    }, MAP_WAIT_MS);
    return () => window.clearTimeout(timer);
  }, [support]);
  if (support === "unsupported") return <MapUnsupportedNotice />;
  return support === "ok" ? <MapLibreScene /> : null;
};
