"use client";

import { useState, useSyncExternalStore } from "react";
import { createStore } from "@/lib/store";
import { firstStepsRoles, type FirstStepsTypes } from "./first-steps-copy";

const steps = createStore<ReadonlySet<string>>(new Set());

const completionKey = "findlyfy:first-steps:completed";

const storageKey = (role: FirstStepsTypes.Role, flag: "dismissed" | "read") => `findlyfy:first-steps:${flag}:${role}`;

const isMarked = (key: string) => {
  if (steps.get().has(key)) return true;
  try {
    return window.localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
};

const mark = (key: string) => {
  try {
    window.localStorage.setItem(key, "1");
  } catch {
    // The local store still covers remounts in this tab.
  }
  steps.set(new Set([...steps.get(), key]));
};

const subscribe = (listener: () => void) => {
  window.addEventListener("storage", listener);
  const unsubscribe = steps.subscribe(listener);
  return () => {
    window.removeEventListener("storage", listener);
    unsubscribe();
  };
};

const isRead = (role: FirstStepsTypes.Role) =>
  isMarked(storageKey(role, "dismissed")) || isMarked(storageKey(role, "read"));

export const markFirstStepRead = (role: FirstStepsTypes.Role) => {
  if (!isRead(role)) mark(storageKey(role, "read"));
};

export const completeFirstSteps = () => mark(completionKey);

export const useFirstStepsCompleted = () =>
  useSyncExternalStore(subscribe, () => isMarked(completionKey), () => false);

export const useFirstStepRead = (role: FirstStepsTypes.Role) =>
  useSyncExternalStore(subscribe, () => isRead(role), () => false);

export const useReadFirstStepsCount = () =>
  useSyncExternalStore(subscribe, () => firstStepsRoles.filter(isRead).length, () => 0);

export const useFirstSteps = (role: FirstStepsTypes.Role) => {
  const key = storageKey(role, "dismissed");
  const dismissed = useSyncExternalStore(subscribe, () => isMarked(key), () => true);
  const [open, setOpen] = useState(false);

  const close = (read: boolean) => {
    setOpen(false);
    if (read) mark(key);
  };

  return { dismissed, open: open && !dismissed, show: () => setOpen(true), close };
};
