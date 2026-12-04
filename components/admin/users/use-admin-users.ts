import { useCallback, useEffect, useRef, useState } from "react";
import { fetchAdminUsers, moderateAdminProfile } from "@/lib/admin/users-client";
import type { AdminUsersTypes } from "@/lib/admin/users.types";

const SEARCH_DELAY_MS = 300;

/** Таблиця акаунтів: фільтр і пошук скидають список, далі підгрузка курсором; приховання профілю перечитує список. */
export const useAdminUsers = (initialPage: AdminUsersTypes.Page) => {
  const [items, setItems] = useState(initialPage.items);
  const [next, setNext] = useState(initialPage.next);
  const [filter, setFilter] = useState<AdminUsersTypes.Filter>("all");
  const [query, setQuery] = useState("");
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const [moderating, setModerating] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const loading = useRef(false);
  const first = useRef(true);
  const sentinel = useRef<HTMLDivElement>(null);
  const rows = useRef<HTMLTableSectionElement>(null);
  const focusIndex = useRef<number | null>(null);
  const count = useRef(initialPage.items.length);

  const load = useCallback(async (before: string | null, replace: boolean, moveFocus = false) => {
    if (loading.current) return;
    loading.current = true;
    setState("loading");
    try {
      const page = await fetchAdminUsers({ before, filter, q: query.trim() });
      if (moveFocus && page.items.length) focusIndex.current = count.current;
      setItems((previous) => (replace ? page.items : [...previous, ...page.items]));
      setNext(page.next);
      setState("idle");
    } catch {
      setState("error");
    } finally {
      loading.current = false;
    }
  }, [filter, query]);

  const loadMore = useCallback(async (moveFocus = false) => {
    if (next) await load(next, false, moveFocus);
  }, [load, next]);

  useEffect(() => {
    count.current = items.length;
  }, [items]);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const timer = setTimeout(() => void load(null, true), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [load]);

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

  const moderate = useCallback(async (id: string, change: Parameters<typeof moderateAdminProfile>[1]) => {
    setModerating(id);
    setActionError(null);
    try {
      await moderateAdminProfile(id, change);
      await load(null, true);
      return true;
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Не вдалося виконати дію.");
      return false;
    } finally {
      setModerating(null);
    }
  }, [load]);

  return { items, next, state, filter, setFilter, query, setQuery, sentinel, rows, loadMore, moderate, moderating, actionError };
};
