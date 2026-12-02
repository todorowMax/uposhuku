export const ERROR_FILTERS = {
  period: { label: "Період", options: { "1": "24 години", "7": "7 днів", "30": "30 днів" }, fallback: "7" },
  source: { label: "Джерело", options: { all: "Усі джерела", client: "Браузер", server: "Сервер", worker: "Worker" }, fallback: "all" },
  level: { label: "Рівень", options: { all: "Усі рівні", error: "Помилка", warn: "Попередження" }, fallback: "all" },
  status: { label: "Стан", options: { all: "Усі стани", open: "Відкрито", resolved: "Виправлено", ignored: "Ігнорується" }, fallback: "all" },
} as const;

export namespace ErrorFiltersTypes {
  export type Key = keyof typeof ERROR_FILTERS;
  export type Value = Record<Key, string>;
  export type Params = Record<string, string | string[] | undefined>;
}

const FILTER_KEYS = Object.keys(ERROR_FILTERS) as ErrorFiltersTypes.Key[];

export const parseErrorFilters = (params: ErrorFiltersTypes.Params): ErrorFiltersTypes.Value => {
  const values = FILTER_KEYS.map((key) => {
    const value = params[key];
    const { options, fallback } = ERROR_FILTERS[key];
    return [key, typeof value === "string" && Object.hasOwn(options, value) ? value : fallback] as const;
  });
  return Object.fromEntries(values) as ErrorFiltersTypes.Value;
};

export const errorJournalHref = (filters: ErrorFiltersTypes.Value, fingerprint?: string) => {
  const params = new URLSearchParams(FILTER_KEYS
    .filter((key) => filters[key] !== ERROR_FILTERS[key].fallback)
    .map((key) => [key, filters[key]]));
  const path = fingerprint ? `/admin/errors/${encodeURIComponent(fingerprint)}` : "/admin/errors";
  return params.size ? `${path}?${params}` : path;
};

export const errorFilterLabel = (key: ErrorFiltersTypes.Key, value: string) => {
  const { options } = ERROR_FILTERS[key];
  return Object.hasOwn(options, value) ? options[value as keyof typeof options] : "Невідомо";
};
