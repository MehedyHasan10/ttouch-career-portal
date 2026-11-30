import type { Request } from "express";
import { z } from "zod";

// Server-side pagination for admin lists. A list endpoint returns
// { items, total, page, pageSize, totalPages } when the request carries
// `page` or `pageSize`, and its original full array otherwise, so existing
// consumers (dropdowns, public pages) keep working.

export const MAX_PAGE_SIZE = 500;

const pageSchema = z.object({
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(10),
});

export const isPaged = (req: Request) => req.query.page !== undefined || req.query.pageSize !== undefined;

export function pageParams(req: Request) {
  const { page, pageSize } = pageSchema.parse({ page: req.query.page, pageSize: req.query.pageSize });
  return { page, pageSize, skip: (page - 1) * pageSize, take: pageSize };
}

export function paged<T, E extends object = object>(
  items: T[],
  total: number,
  { page, pageSize }: { page: number; pageSize: number },
  extra?: E,
) {
  return { items, total, page, pageSize, totalPages: Math.max(1, Math.ceil(total / pageSize)), ...extra };
}

/** A trimmed query-string value, or undefined when empty or "ALL". */
export function queryText(req: Request, key: string, max = 200) {
  const value = req.query[key];
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim().slice(0, max);
  return trimmed && trimmed !== "ALL" ? trimmed : undefined;
}

/** One of `allowed`, or undefined; anything else is a 400. */
export function queryEnum<T extends string>(req: Request, key: string, allowed: readonly T[]) {
  const value = queryText(req, key);
  if (value === undefined) return undefined;
  return z.enum(allowed as [T, ...T[]], { errorMap: () => ({ message: `${key} must be one of: ${allowed.join(", ")}` }) }).parse(value);
}

/** An ISO date-time from the query string; invalid values are a 400. */
export function queryDate(req: Request, key: string) {
  const value = queryText(req, key, 40);
  if (value === undefined) return undefined;
  return z.coerce.date({ errorMap: () => ({ message: `${key} must be a valid date` }) }).parse(value);
}

/** A Prisma date filter for an optional from/to range. */
export function dateRange(req: Request, fromKey = "from", toKey = "to") {
  const gte = queryDate(req, fromKey);
  const lte = queryDate(req, toKey);
  return gte || lte ? { ...(gte ? { gte } : {}), ...(lte ? { lte } : {}) } : undefined;
}

/** Sort key and direction from `sort`/`order`, limited to `allowed`. */
export function sortParams<K extends string>(req: Request, allowed: readonly K[], fallback: K, fallbackOrder: "asc" | "desc" = "desc") {
  const key = queryEnum(req, "sort", allowed) ?? fallback;
  const order = queryEnum(req, "order", ["asc", "desc"] as const) ?? fallbackOrder;
  return { key, order };
}

/**
 * Escapes LIKE wildcards. Prisma's `contains` passes % and _ through as
 * wildcards, so a search for "_" would otherwise match every row.
 */
export const escapeLike = (text: string) => text.replace(/[\\%_]/g, "\\$&");

/** The `search` query value, escaped for Prisma `contains`. */
export function querySearch(req: Request, key = "search") {
  const value = queryText(req, key);
  return value === undefined ? undefined : escapeLike(value);
}
