"use client";

import { mapModeStore } from "@/lib/feed/map-requests";
import { useActiveRequest } from "@/lib/requests/offers";
import { createStore, useStore } from "@/lib/store";
import { openAfterLayers } from "@/lib/ui/use-layer-history";
import { filterPanelOpen, filterTagsPickerOpen } from "./filters";

type SpecialistList = {
  status: "closed" | "opening" | "open" | "profile";
  trigger: HTMLElement | null;
  restore: { id: string | null; top: number };
};

let lastScroll = 0;

export const rememberSpecialistListScroll = (top: number) => {
  lastScroll = top;
};

export const specialistListStore = createStore<SpecialistList>({ status: "closed", trigger: null, restore: { id: null, top: 0 } });

export const useCanOpenSpecialistList = () => {
  const mode = useStore(mapModeStore);
  const request = useActiveRequest();
  return mode === "performers" && !request;
};

export const openSpecialistList = (trigger?: HTMLElement | null) => {
  if (mapModeStore.get() !== "performers" || specialistListStore.get().status !== "closed") return;
  const opening: SpecialistList = { status: "opening", trigger: trigger ?? null, restore: { id: null, top: lastScroll } };
  specialistListStore.set(opening);
  filterPanelOpen.set(false);
  filterTagsPickerOpen.set(false);
  openAfterLayers(() => {
    if (specialistListStore.get() !== opening) return;
    if (mapModeStore.get() !== "performers") {
      closeSpecialistList();
      return;
    }
    specialistListStore.set({ ...opening, status: "open" });
  });
};

export const closeSpecialistList = () => {
  const list = specialistListStore.get();
  if (list.status !== "closed") specialistListStore.set({ ...list, status: "closed" });
};

export const suspendListForProfile = (id: string, top: number) => {
  const list = specialistListStore.get();
  if (list.status === "open") specialistListStore.set({ ...list, status: "profile", restore: { id, top } });
};

export const restoreSpecialistList = () => {
  const list = specialistListStore.get();
  if (list.status === "profile") specialistListStore.set({ ...list, status: "open" });
};
