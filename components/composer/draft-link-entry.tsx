"use client";

import { useEffect } from "react";
import { startDraftLink, stopDraftLink } from "@/lib/requests/draft-link-client";

export const DraftLinkEntry = () => {
  useEffect(() => {
    startDraftLink();
    const onHashChange = () => startDraftLink();
    window.addEventListener("hashchange", onHashChange);
    return () => { window.removeEventListener("hashchange", onHashChange); stopDraftLink(); };
  }, []);
  return <h1 className="sr-only">Підготовлена чернетка запиту</h1>;
};
