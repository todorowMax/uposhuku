"use client";

import { useLayoutEffect } from "react";
import { createStore, useStore } from "@/lib/store";

const noticeTopStore = createStore<number | null>(null);
const noticeSelector = ".consent-banner, .ui-toast";
const stackSelector = "[data-top-stack]";
const controls = ".first-steps-dock, .bottom-controls, .draft-library-trigger, .feed-tab";
const observed = [noticeSelector, stackSelector, ".composer", controls].join(", ");

export const useNoticeTop = () => useStore(noticeTopStore);

const measure = () => {
  const root = document.documentElement;
  const notices = [...document.querySelectorAll<HTMLElement>(noticeSelector)];
  const top = notices.length ? Math.min(...notices.map((notice) => notice.offsetTop)) : null;
  noticeTopStore.set(top);
  root.style.setProperty("--map-notice-height", top === null ? "" : `${Math.max(0, window.innerHeight - top)}px`);
  const stack = document.querySelector(stackSelector);
  const form = stack?.querySelector<HTMLElement>(".composer");
  if (form) root.style.setProperty("--map-form-top", `${form.offsetTop}px`);
  if (!root.dataset.mapUnsupported) return;
  const bottom = Math.max(0, ...[...(stack?.children ?? [])].map((item) => item.getBoundingClientRect().bottom));
  const buttons = [...document.querySelectorAll(controls)].map((item) => item.getBoundingClientRect()).filter((box) => box.height);
  const limit = Math.min(window.innerHeight, ...buttons.map((box) => box.top));
  root.style.setProperty("--map-stack-bottom", `${bottom}px`);
  root.style.setProperty("--map-controls-height", `${window.innerHeight - limit}px`);
};

/** Один спостерігач для дока й повідомлення про недоступну карту, незалежно від стану підказок. */
export const useMapNotices = () => {
  useLayoutEffect(() => {
    const root = document.documentElement;
    const sizes = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(measure);
    const refresh = () => {
      sizes?.disconnect();
      document.querySelectorAll(observed).forEach((item) => sizes?.observe(item));
      measure();
    };
    const observer = new MutationObserver((records) => {
      const changed = records.some(({ type, addedNodes, removedNodes }) => type === "attributes" ||
        [...addedNodes, ...removedNodes].some((node) =>
          node instanceof Element && (node.matches(observed) || node.querySelector(observed)),
        ),
      );
      if (changed) refresh();
    });
    observer.observe(document.body, { childList: true, subtree: true });
    observer.observe(root, { attributes: true, attributeFilter: ["data-map-unsupported"] });
    window.addEventListener("resize", measure);
    refresh();
    return () => {
      observer.disconnect();
      sizes?.disconnect();
      window.removeEventListener("resize", measure);
      noticeTopStore.set(null);
      for (const key of ["--map-notice-height", "--map-stack-bottom", "--map-controls-height", "--map-form-top"]) root.style.removeProperty(key);
    };
  }, []);
};
