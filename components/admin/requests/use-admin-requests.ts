import { useCallback, useEffect, useRef, useState } from "react";
import type { AdminRequestsTypes } from "@/lib/admin/requests";
import { fetchAdminRequests, moderateAdminRequest } from "@/lib/admin/requests-client";

const SEARCH_DELAY_MS = 300;

/** Список запитів: фільтр і пошук скидають список, далі підгрузка курсором (сторожок у кінці й кнопка). */
export const useAdminRequests = (initialPage: AdminRequestsTypes.Page, initialQuery: string) => {
  const [items, setItems] = useState(initialPage.items);
  const [next, setNext] = useState(initialPage.next);
  const [filter, setFilter] = useState<AdminRequestsTypes.Filter>("all");
  const [query, setQuery] = useState(initialQuery);
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const [moderating, setModerating] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const sentinel = useRef<HTMLDivElement>(null);
  const busy = useRef(false);
  const first = useRef(true);

  const load = useCallback(async (before: string | null, replace: boolean) => {
    if (busy.current) return;
    busy.current = true;
    setState("loading");
    try {
      const page = await fetchAdminRequests({ before, filter, q: query.trim() });
      setItems((previous) => (replace ? page.items : [...previous, ...page.items]));
      setNext(page.next);
      setState("idle");
    } catch {
      setState("error");
    } finally {
      busy.current = false;
    }
  }, [filter, query]);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const timer = setTimeout(() => void load(null, true), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [load]);

  useEffect(() => {
    if (!next || state !== "idle" || !sentinel.current || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) void load(next, false);
    });
    observer.observe(sentinel.current);
    return () => observer.disconnect();
  }, [load, next, state]);

  const moderate = useCallback(async (id: string, change: Parameters<typeof moderateAdminRequest>[1]) => {
    setModerating(id);
    setActionError(null);
    try {
      await moderateAdminRequest(id, change);
      await load(null, true);
      return true;
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Не вдалося виконати дію.");
      return false;
    } finally {
      setModerating(null);
    }
  }, [load]);

  return { items, next, state, filter, setFilter, query, setQuery, sentinel, loadMore: () => (next ? load(next, false) : undefined), moderate, moderating, actionError };
};
