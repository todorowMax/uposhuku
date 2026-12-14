"use client";

import { useEffect } from "react";
import { setSpecialistSearchInput } from "./request-tags";

const SEARCH_DELAY_MS = 350;

export const useSpecialistSearchInput = (tags: readonly string[], hasDescription: boolean, immediate = false) => {
  useEffect(() => {
    if (immediate || (!hasDescription && tags.length === 0)) {
      setSpecialistSearchInput(tags, hasDescription);
      return;
    }
    const timer = window.setTimeout(() => setSpecialistSearchInput(tags, hasDescription), SEARCH_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [tags, hasDescription, immediate]);
};
