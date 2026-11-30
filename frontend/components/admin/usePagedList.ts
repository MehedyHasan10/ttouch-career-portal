"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { request } from "@/lib/api";

export type PageResponse<T> = {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
};

type Params = Record<string, string | number | boolean | null | undefined>;

/** Query string for list params, leaving out empty values and "ALL". */
export function toQuery(params: Params) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "" || value === "ALL") continue;
    search.set(key, String(value));
  }
  return search.toString();
}

/** Start of a local calendar day ("YYYY-MM-DD") as an ISO timestamp. */
export function dayStartIso(day: string) {
  if (!day) return undefined;
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d, 0, 0, 0, 0).toISOString();
}

/** End of a local calendar day ("YYYY-MM-DD") as an ISO timestamp. */
export function dayEndIso(day: string) {
  if (!day) return undefined;
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d, 23, 59, 59, 999).toISOString();
}

/** `value`, updated only after it has stopped changing for `delay` ms. */
export function useDebouncedValue<T>(value: T, delay = 300) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

/**
 * Loads one page of a server-paginated admin list. Changing `params`
 * (search, filters, sort) returns to page 1; out-of-order responses are
 * ignored. The full response is exposed for endpoint extras such as stats.
 */
export function usePagedList<T, E extends object = object>(
  endpoint: string,
  params: Params = {},
  options: { pageSize?: number; enabled?: boolean } = {},
) {
  const enabled = options.enabled ?? true;
  const [page, setPage] = useState(1);
  const [pageSize, setPageSizeState] = useState(options.pageSize ?? 10);
  const [response, setResponse] = useState<(PageResponse<T> & E) | null>(null);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);

  const filterKey = toQuery(params);
  const lastFilterKey = useRef(filterKey);

  // New filters start from the first page.
  if (lastFilterKey.current !== filterKey) {
    lastFilterKey.current = filterKey;
    if (page !== 1) setPage(1);
  }

  const load = useCallback(async () => {
    if (!enabled) return;
    const id = ++requestId.current;
    setLoading(true);
    try {
      const query = toQuery({ ...Object.fromEntries(new URLSearchParams(filterKey)), page, pageSize });
      const separator = endpoint.includes("?") ? "&" : "?";
      const result = await request<PageResponse<T> & E>(`${endpoint}${separator}${query}`);
      if (id !== requestId.current) return;
      setResponse(result);
      setError(null);
      // The page may no longer exist after deletions or a smaller total.
      if (result.total > 0 && page > result.totalPages) setPage(result.totalPages);
    } catch (err) {
      if (id !== requestId.current) return;
      setError(err instanceof Error ? err.message : "Unable to load data");
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [endpoint, filterKey, page, pageSize, enabled]);

  useEffect(() => {
    void load();
  }, [load]);

  const setPageSize = useCallback((size: number) => {
    setPageSizeState(size);
    setPage(1);
  }, []);

  return {
    items: response?.items ?? [],
    total: response?.total ?? 0,
    response,
    page,
    pageSize,
    setPage,
    setPageSize,
    loading,
    error,
    refresh: load,
  };
}
