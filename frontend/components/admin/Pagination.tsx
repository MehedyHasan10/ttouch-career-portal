"use client";

import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from "lucide-react";

export const PAGE_SIZES = [10, 50, 100];
export const MAX_PAGE_SIZE = 500;

const navButton =
  "inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:border-primary-200 hover:text-primary-700 disabled:cursor-not-allowed disabled:opacity-40";
const control =
  "h-9 rounded-lg border border-slate-200 bg-white px-2 text-sm text-slate-700 outline-none focus:border-primary-400 focus:ring-2 focus:ring-primary-100";

type Props = {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  loading?: boolean;
  /** Noun for the record count, e.g. "applications". */
  label?: string;
};

/**
 * Pager used by every admin list: 10/50/100/custom rows, first/previous/
 * next/last, direct page entry and the visible range of the total.
 */
export default function Pagination({ page, pageSize, total, onPageChange, onPageSizeChange, loading, label = "records" }: Props) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const current = Math.min(page, totalPages);
  const first = total ? (current - 1) * pageSize + 1 : 0;
  const last = Math.min(current * pageSize, total);

  const [custom, setCustom] = useState(!PAGE_SIZES.includes(pageSize));
  const [sizeDraft, setSizeDraft] = useState(String(pageSize));
  const [pageDraft, setPageDraft] = useState(String(current));

  useEffect(() => setPageDraft(String(current)), [current]);
  useEffect(() => setSizeDraft(String(pageSize)), [pageSize]);

  const goTo = (target: number) => onPageChange(Math.min(Math.max(1, target), totalPages));

  function applyPage() {
    const value = Number(pageDraft);
    if (Number.isInteger(value) && value >= 1) goTo(value);
    else setPageDraft(String(current));
  }

  function applySize() {
    const value = Math.floor(Number(sizeDraft));
    if (Number.isFinite(value) && value >= 1) onPageSizeChange(Math.min(value, MAX_PAGE_SIZE));
    else setSizeDraft(String(pageSize));
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/50 px-4 py-3 text-sm text-slate-600 sm:px-6">
      <p aria-live="polite" className={loading ? "opacity-60" : undefined}>
        {total ? (
          <>
            Showing <strong className="text-slate-900">{first.toLocaleString()}–{last.toLocaleString()}</strong> of{" "}
            <strong className="text-slate-900">{total.toLocaleString()}</strong> {label}
          </>
        ) : (
          `No ${label}`
        )}
      </p>

      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2 text-xs text-slate-500">
          Rows
          <select
            aria-label="Rows per page"
            className={control}
            value={custom ? "custom" : String(pageSize)}
            onChange={(e) => {
              if (e.target.value === "custom") {
                setCustom(true);
                return;
              }
              setCustom(false);
              onPageSizeChange(Number(e.target.value));
            }}
          >
            {PAGE_SIZES.map((size) => (
              <option key={size} value={size}>{size}</option>
            ))}
            <option value="custom">Custom</option>
          </select>
        </label>
        {custom && (
          <input
            type="number"
            min={1}
            max={MAX_PAGE_SIZE}
            aria-label={`Custom rows per page (1–${MAX_PAGE_SIZE})`}
            title={`1–${MAX_PAGE_SIZE} rows`}
            value={sizeDraft}
            onChange={(e) => setSizeDraft(e.target.value)}
            onBlur={applySize}
            onKeyDown={(e) => e.key === "Enter" && applySize()}
            className={`${control} w-20`}
          />
        )}

        <div className="flex items-center gap-1">
          <button type="button" aria-label="First page" title="First page" disabled={current <= 1} onClick={() => goTo(1)} className={navButton}>
            <ChevronsLeft size={16} />
          </button>
          <button type="button" aria-label="Previous page" title="Previous page" disabled={current <= 1} onClick={() => goTo(current - 1)} className={navButton}>
            <ChevronLeft size={16} />
          </button>
          <span className="flex items-center gap-1.5 px-1 text-xs text-slate-500">
            Page
            <input
              type="number"
              min={1}
              max={totalPages}
              aria-label="Page number"
              value={pageDraft}
              onChange={(e) => setPageDraft(e.target.value)}
              onBlur={applyPage}
              onKeyDown={(e) => e.key === "Enter" && applyPage()}
              className={`${control} w-16 text-center`}
            />
            of {totalPages.toLocaleString()}
          </span>
          <button type="button" aria-label="Next page" title="Next page" disabled={current >= totalPages} onClick={() => goTo(current + 1)} className={navButton}>
            <ChevronRight size={16} />
          </button>
          <button type="button" aria-label="Last page" title="Last page" disabled={current >= totalPages} onClick={() => goTo(totalPages)} className={navButton}>
            <ChevronsRight size={16} />
          </button>
        </div>
      </div>
    </div>
  );
}
