"use client";

import { useLayoutEffect } from "react";
import { createStore, useStore } from "@/lib/store";

// The consent and Telegram cards occupy the same corner. Use their actual
// bounds, so larger text or an extra line does not cover the dock.
const noticeTopStore = createStore<number | null>(null);
const noticeSelector = ".consent-banner, .ui-toast";
const positionTrigger = `${noticeSelector}, .feed-tab, .draft-library-trigger`;

export const useFirstStepsDock = () => {
  const noticeTop = useStore(noticeTopStore);

  useLayoutEffect(() => {
    const sizes = new ResizeObserver(() => update());
    const update = () => {
      const notices = [...document.querySelectorAll<HTMLElement>(noticeSelector)];
      sizes.disconnect();
      notices.forEach((notice) => sizes.observe(notice));
      noticeTopStore.set(notices.length ? Math.min(...notices.map((notice) => notice.offsetTop)) : null);
    };
    const observer = new MutationObserver((records) => {
      const changed = records.some(({ addedNodes, removedNodes }) =>
        [...addedNodes, ...removedNodes].some((node) =>
          node instanceof Element && (node.matches(positionTrigger) || node.querySelector(positionTrigger)),
        ),
      );
      if (changed) update();
    });
    observer.observe(document.body, { childList: true, subtree: true });
    window.addEventListener("resize", update);
    update();
    return () => {
      observer.disconnect();
      sizes.disconnect();
      window.removeEventListener("resize", update);
      noticeTopStore.set(null);
    };
  }, []);

  return noticeTop === null ? undefined : window.innerHeight - noticeTop;
};

export const useFirstStepsNoticeTop = () => useStore(noticeTopStore);
