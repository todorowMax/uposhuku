"use client";

import { useState, useSyncExternalStore } from "react";
import { createStore } from "@/lib/store";
import type { FirstStepsTypes } from "./first-steps-copy";

const dismissedSteps = createStore<ReadonlySet<FirstStepsTypes.Role>>(new Set());

const storageKey = (role: FirstStepsTypes.Role) => `findlyfy:first-steps:dismissed:${role}`;

const isDismissed = (role: FirstStepsTypes.Role) => {
  if (dismissedSteps.get().has(role)) return true;
  try {
    return window.localStorage.getItem(storageKey(role)) === "1";
  } catch {
    return false;
  }
};

const markDismissed = (role: FirstStepsTypes.Role) => {
  try {
    window.localStorage.setItem(storageKey(role), "1");
  } catch {
    // The local store still covers remounts in this tab.
  }
  dismissedSteps.set(new Set([...dismissedSteps.get(), role]));
};

const subscribe = (listener: () => void) => {
  window.addEventListener("storage", listener);
  const unsubscribe = dismissedSteps.subscribe(listener);
  return () => {
    window.removeEventListener("storage", listener);
    unsubscribe();
  };
};

export const useFirstSteps = (role: FirstStepsTypes.Role) => {
  const dismissed = useSyncExternalStore(subscribe, () => isDismissed(role), () => true);
  const [open, setOpen] = useState(false);

  const close = (read: boolean) => {
    setOpen(false);
    if (read) markDismissed(role);
  };

  return { dismissed, open: open && !dismissed, show: () => setOpen(true), close };
};
