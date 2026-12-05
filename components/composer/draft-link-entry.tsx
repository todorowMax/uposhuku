"use client";

import { useEffect } from "react";
import { startDraftLink, stopDraftLink } from "@/lib/requests/draft-link-client";

export const DraftLinkEntry = () => {
  useEffect(() => {
    const onHashChange = () => startDraftLink();
    onHashChange();
    window.addEventListener("hashchange", onHashChange);
    return () => { window.removeEventListener("hashchange", onHashChange); stopDraftLink(); };
  }, []);
  return null;
};
