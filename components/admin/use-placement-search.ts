"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { searchPlacementAccounts } from "@/lib/admin/placement-client";

type SearchResult = Awaited<ReturnType<typeof searchPlacementAccounts>>;

export const usePlacementSearch = () => {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const activeQuery = useRef("");
  const requestId = useRef(0);
  const [result, setResult] = useState<SearchResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const search = async (value: string) => {
    const id = ++requestId.current;
    activeQuery.current = value;
    setError("");
    setBusy(true);
    try {
      const latest = await searchPlacementAccounts(value);
      if (requestId.current === id) setResult(latest);
    } catch (problem) {
      if (requestId.current === id) setError(problem instanceof Error ? problem.message : "Не вдалося знайти акаунт.");
    } finally {
      if (requestId.current === id) setBusy(false);
    }
  };

  const onChanged = () => {
    router.refresh();
    if (activeQuery.current) void search(activeQuery.current);
  };

  const clear = () => {
    setResult(null);
    activeQuery.current = "";
    setQuery("");
    setError("");
  };

  return { query, setQuery, result, busy, error, search, onChanged, clear };
};
