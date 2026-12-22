import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useFilterPanel } from "@/components/composer/use-filter-panel";
import { useSpecialistFilters } from "@/components/composer/use-specialist-filters";
import { cityFilter, clearFilter, filterTags, groupFilter, onlineFilter } from "@/lib/map/filters";
import { setRealPerformers } from "@/lib/map/performers";
import { setSpecialistSearchInput } from "@/lib/map/request-tags";
import type { Performer } from "@/lib/map/types";
import { useSpecialistSearchInput } from "@/lib/map/use-specialist-search-input";

const person = (id: string, tags: string[], { cityId, online }: { cityId: string; online: boolean }): Performer => ({
  id, tags, cityId, online, tier: 2, lat: 50, lng: 30, avatarIndex: 0, name: id, specialty: "", works: [], bio: "",
});
const empty: string[] = [];

beforeEach(() => {
  setRealPerformers([
    person("a", ["branding"], { cityId: "kyiv", online: true }),
    person("b", ["wordpress"], { cityId: "lviv", online: false }),
    person("c", [], { cityId: "kyiv", online: false }),
  ]);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  setSpecialistSearchInput([], false);
  clearFilter(groupFilter);
  clearFilter(cityFilter);
  clearFilter(filterTags);
  onlineFilter.set(false);
  setRealPerformers([]);
});

it("швидке введення і очищення не застосовують застарілі теги", () => {
  vi.useFakeTimers();
  const { result, rerender } = renderHook(({ tags, hasDescription }) => {
    useSpecialistSearchInput(tags, hasDescription);
    return useSpecialistFilters();
  }, { initialProps: { tags: empty, hasDescription: false } });

  rerender({ tags: ["zapier"], hasDescription: true });
  act(() => vi.advanceTimersByTime(349));
  expect(result.current.ids).toEqual(["a", "b", "c"]);
  rerender({ tags: empty, hasDescription: false });
  act(() => vi.advanceTimersByTime(350));
  expect(result.current.ids).toEqual(["a", "b", "c"]);

  rerender({ tags: ["branding"], hasDescription: true });
  act(() => vi.advanceTimersByTime(350));
  expect(result.current.ids).toEqual(["a"]);
  expect(result.current.shown).toBe(1);
  rerender({ tags: empty, hasDescription: false });
  expect(result.current.ids).toEqual(["a", "b", "c"]);
});

it("поєднує теги, місто, онлайн і групу. Скидання лишає теги опису", () => {
  const { result } = renderHook(() => {
    const filters = useSpecialistFilters();
    const panel = useFilterPanel(filters.pool, filters.cityPool);
    return { filters, panel };
  });

  act(() => {
    setSpecialistSearchInput(["branding"], true);
    filterTags.set(["wordpress"]);
  });
  expect(result.current.filters.ids).toEqual(["a", "b"]);
  act(() => {
    cityFilter.set(["lviv"]);
    onlineFilter.set(true);
    groupFilter.set(["design"]);
  });
  expect(result.current.filters.ids).toEqual([]);
  expect(result.current.filters.shown).toBe(0);
  expect(result.current.filters.background.map(({ id }) => id)).toEqual(["a", "b", "c"]);
  expect(result.current.filters.selectedGroups).toEqual(["design"]);
  expect(result.current.filters.groups.map(({ id, count }) => [id, count])).toEqual([["design", 0]]);
  expect(result.current.panel.visibleCities.map(({ id, count }) => [id, count])).toEqual([["kyiv", 1], ["lviv", 0]]);
  act(result.current.panel.reset);
  expect(result.current.filters.ids).toEqual(["a"]);
  expect(result.current.filters.background).toEqual([]);
  expect(result.current.filters.active).toBe(0);
});
