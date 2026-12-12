"use client";

// components/maplibre/use-touch-sheets.ts
//
// Тап по маркеру на пристрої без наведення (телефон, планшет): група відкриває шторку зі списком людей,
// одиночний портрет — шторку з короткою карткою. Два тапи поспіль лишаються подвійним тапом MapLibre
// (наближення), тож шторка відкривається з невеликою затримкою: модальна шторка закрила б карту
// від другого тапу. Початок масштабування (подвійний тап, щипок, «Наблизити») закриває шторку.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { RefObject } from "react";
import type { GeoJSONSource, Map as MapLibreMap, MapGeoJSONFeature } from "maplibre-gl";
import type { Point } from "geojson";
import type { MapRequest } from "@/lib/feed/types";
import type { Performer } from "@/lib/map/types";
import { groupMembers } from "@/lib/map/placement-order";
import { pickRequestsByRid } from "@/lib/map/request-group";
import { EVENTS, track } from "@/lib/telemetry/track";

/** Скільки чекаємо другого тапу, перш ніж відкрити шторку. */
export const DOUBLE_TAP_WAIT_MS = 300;
const ZOOM_AFTER_EXPAND = 0.3;
const ZOOM_FLIGHT_MS = 620;

/** Політ камери зі сцени (з урахуванням меж панорами): карта, центр, масштаб, тривалість. */
type FlyTo = (map: MapLibreMap, ...flight: [center: [number, number], zoom: number, duration: number]) => void;

export namespace TouchSheetsTypes {
  export interface Group {
    members: Performer[];
    requests: MapRequest[];
    feature: MapGeoJSONFeature;
  }
  export type State = { kind: "group"; group: Group } | { kind: "pin"; performer: Performer } | null;
  export type Selection = Exclude<State, { kind: "group" }> | {
    kind: "group";
    group: Omit<Group, "members"> & { memberIds: Set<string> };
  };
  export interface Handlers {
    /** Забрати вибрану людину й запит перед наближенням до групи. */
    clearSelection: () => void;
  }
  export interface Options {
    mapRef: RefObject<MapLibreMap | null>;
    mapReady: boolean;
    people: Performer[];
    requests: RefObject<MapRequest[]>;
    /** Запити, що живлять джерело `requests-map` (після фільтрів): з них складається список кластера запитів. */
    mapRequests: RefObject<MapRequest[]>;
    handlers: RefObject<Handlers>;
    flyToRef: RefObject<FlyTo | null>;
  }
}

export const useTouchSheets = ({ mapRef, mapReady, people, requests, mapRequests, handlers, flyToRef }: TouchSheetsTypes.Options) => {
  const [selection, setSelection] = useState<TouchSheetsTypes.Selection>(null);
  const state = useMemo(() => selection?.kind === "group"
    ? { kind: "group" as const, group: { ...selection.group, members: groupMembers(people, selection.group.memberIds) } }
    : selection, [selection, people]);
  const waitRef = useRef(0);

  const cancelWait = useCallback(() => {
    window.clearTimeout(waitRef.current);
    waitRef.current = 0;
  }, []);
  const close = useCallback(() => setSelection(null), []);

  const openGroup = useCallback(
    async (feature: MapGeoJSONFeature) => {
      const map = mapRef.current;
      if (!map) return;
      const clusterId = feature.properties?.cluster_id as number;
      if (feature.layer.id === "req-clusters") {
        const leaves = await (map.getSource("requests-map") as GeoJSONSource).getClusterLeaves(clusterId, Infinity, 0).catch(() => []);
        const picked = pickRequestsByRid(mapRequests.current, leaves.map((leaf) => leaf.properties?.rid as string | undefined));
        if (picked.length) setSelection({ kind: "group", group: { memberIds: new Set(), requests: picked, feature } });
        return;
      }
      const leaves = await (map.getSource("people") as GeoJSONSource).getClusterLeaves(clusterId, Infinity, 0).catch(() => []);
      const ids = new Set(leaves.map((leaf) => leaf.properties?.id as string));
      const requestIds = new Set(leaves.map((leaf) => leaf.properties?.rid as string));
      const own = requests.current.filter((request) => requestIds.has(request.id));
      if (!people.some((person) => ids.has(person.id)) && !own.length) return;
      setSelection({ kind: "group", group: { memberIds: ids, requests: own, feature } });
    },
    [mapRef, people, requests, mapRequests]
  );

  const openPin = useCallback(
    (feature: MapGeoJSONFeature) => {
      const performer = people.find((item) => item.id === feature.properties?.id);
      if (!performer) return;
      track(EVENTS.markerClicked, { tier: performer.tier });
      setSelection({ kind: "pin", performer });
    },
    [people]
  );

  /** Тап по людині чи групі. Другий тап за мить скасовує відкриття: це подвійний тап. */
  const tap = useCallback(
    (feature: MapGeoJSONFeature) => {
      if (waitRef.current) {
        cancelWait();
        return;
      }
      waitRef.current = window.setTimeout(() => {
        waitRef.current = 0;
        if (feature.layer.id === "people-clusters" || feature.layer.id === "req-clusters") void openGroup(feature);
        else openPin(feature);
      }, DOUBLE_TAP_WAIT_MS);
    },
    [cancelWait, openGroup, openPin]
  );

  /** «Наблизити» в шапці шторки: те, що раніше робив тап по групі. */
  const zoomGroup = useCallback(
    async (feature: MapGeoJSONFeature) => {
      const map = mapRef.current;
      const flyTo = flyToRef.current;
      if (!map || !flyTo) return;
      track(EVENTS.groupClicked, { size: Number(feature.properties?.point_count) || 0 });
      handlers.current.clearSelection();
      setSelection(null);
      const zoom = await (map.getSource(feature.source) as GeoJSONSource).getClusterExpansionZoom(feature.properties?.cluster_id as number);
      flyTo(map, (feature.geometry as Point).coordinates as [number, number], zoom + ZOOM_AFTER_EXPAND, ZOOM_FLIGHT_MS);
    },
    [mapRef, flyToRef, handlers]
  );

  // Масштабування карти (подвійний тап, щипок) скасовує очікування й закриває відкриту шторку.
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map) return;
    const onZoomStart = () => {
      cancelWait();
      setSelection(null);
    };
    map.on("zoomstart", onZoomStart);
    return () => {
      map.off("zoomstart", onZoomStart);
      cancelWait();
    };
  }, [mapRef, mapReady, cancelWait]);

  return { state, tap, close, zoomGroup };
};
