import { useCallback, useEffect, useRef, useState } from "react";
import { fetchAdminUsers } from "@/lib/admin/users-client";
import type { AdminUsersTypes } from "@/lib/admin/users.types";

export const useAdminUsers = (initialPage: AdminUsersTypes.Page) => {
  const [items, setItems] = useState(initialPage.items);
  const [next, setNext] = useState(initialPage.next);
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const loading = useRef(false);
  const sentinel = useRef<HTMLDivElement>(null);
  const rows = useRef<HTMLTableSectionElement>(null);
  const focusIndex = useRef<number | null>(null);

  const loadMore = useCallback(async (moveFocus = false) => {
    if (!next || loading.current) return;
    loading.current = true;
    setState("loading");
    try {
      const page = await fetchAdminUsers(next);
      if (moveFocus && page.items.length) focusIndex.current = items.length;
      setItems((previous) => [...previous, ...page.items]);
      setNext(page.next);
      setState("idle");
    } catch {
      setState("error");
    } finally {
      loading.current = false;
    }
  }, [items.length, next]);

  useEffect(() => {
    if (focusIndex.current === null) return;
    rows.current?.rows.item(focusIndex.current)?.querySelector("a")?.focus();
    focusIndex.current = null;
  }, [items]);

  useEffect(() => {
    if (!next || state !== "idle" || !sentinel.current || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) void loadMore();
    });
    observer.observe(sentinel.current);
    return () => observer.disconnect();
  }, [loadMore, next, state]);

  return { items, next, state, sentinel, rows, loadMore };
};
