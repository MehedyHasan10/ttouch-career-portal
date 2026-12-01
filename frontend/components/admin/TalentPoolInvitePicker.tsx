"use client";

import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { FilterX, Loader2, Search } from "lucide-react";
import { mediaUrl, request } from "@/lib/api";
import { statusTone } from "@/lib/statusColors";
import Pagination from "./Pagination";
import { dayEndIso, dayStartIso, toQuery, useDebouncedValue, usePagedList } from "./usePagedList";
import { APPLICATION_STATUSES, InvitationBadge, type InvitationState, type InvitedElsewhere } from "./invitationShared";

type PoolCandidate = {
  id: string;
  joinedAt: string;
  status: string;
  skills: string[];
  department: { id: string; name: string } | null;
  user: { id: string; name: string; email: string; imageUrl: string | null };
  invitation: InvitationState | null;
  invitedElsewhere: InvitedElsewhere | null;
};

type Department = { id: string; name: string };

const SORTS = [
  { value: "joinedAt:desc", label: "Newest in pool" },
  { value: "joinedAt:asc", label: "Oldest in pool" },
  { value: "name:asc", label: "Name A–Z" },
  { value: "name:desc", label: "Name Z–A" },
  { value: "status:asc", label: "Status" },
];

const emptyFilters = { search: "", departmentId: "", from: "", to: "", status: "", invitation: "", sort: "joinedAt:desc" };

const field =
  "h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800 outline-none focus:border-primary-400 focus:ring-2 focus:ring-primary-100";
const caption = "mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-500";
const secondary =
  "inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50";

const formatDate = (value: string) =>
  new Date(value).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });

const canInvite = (c: PoolCandidate) => !c.invitedElsewhere && (!c.invitation || c.invitation.status === "FAILED");

/** Talent pool tab of the exam invitation modal: same filters and selection as the applications tab. */
export default function TalentPoolInvitePicker({
  examId,
  departments,
  selected,
  onChange,
  refreshKey,
}: {
  examId?: string;
  departments: Department[];
  selected: Set<string>;
  onChange: (next: Set<string>) => void;
  refreshKey: number;
}) {
  const [filters, setFilters] = useState(emptyFilters);
  const [selectingAll, setSelectingAll] = useState(false);
  const search = useDebouncedValue(filters.search, 300);
  const [sort, order] = filters.sort.split(":");

  const query = {
    examId,
    search,
    departmentId: filters.departmentId,
    from: dayStartIso(filters.from),
    to: dayEndIso(filters.to),
    status: filters.status,
    invitation: examId ? filters.invitation : "",
  };
  const list = usePagedList<PoolCandidate>("/admin/exams/talent-pool-candidates", { ...query, sort, order }, { pageSize: 10 });
  const { refresh } = list;

  useEffect(() => {
    if (refreshKey) void refresh();
  }, [refreshKey, refresh]);

  const pageSelectable = list.items.filter(canInvite);
  const pageAllSelected = pageSelectable.length > 0 && pageSelectable.every((c) => selected.has(c.id));
  const hasFilters = JSON.stringify({ ...filters, sort: "" }) !== JSON.stringify({ ...emptyFilters, sort: "" });
  const setFilter = (key: keyof typeof emptyFilters, value: string) => setFilters((prev) => ({ ...prev, [key]: value }));

  function toggle(id: string) {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onChange(next);
  }

  function togglePage() {
    const next = new Set(selected);
    for (const c of pageSelectable) {
      if (pageAllSelected) next.delete(c.id);
      else next.add(c.id);
    }
    onChange(next);
  }

  async function selectAllMatching() {
    setSelectingAll(true);
    try {
      const { ids, truncated } = await request<{ ids: string[]; truncated: boolean }>(
        `/admin/exams/talent-pool-candidates/ids?${toQuery(query)}`,
      );
      onChange(new Set([...selected, ...ids]));
      if (truncated) toast("Only the first 5,000 matching candidates were selected.", { icon: "⚠️" });
      else toast.success(`${ids.length} matching talent pool candidate${ids.length === 1 ? "" : "s"} selected`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to select candidates");
    } finally {
      setSelectingAll(false);
    }
  }

  return (
    <div>
      <div className="grid gap-3 border-b border-slate-100 p-4 sm:grid-cols-2 sm:px-6 lg:grid-cols-4">
        <label className="sm:col-span-2">
          <span className={caption}>Search</span>
          <span className="relative block">
            <Search size={16} className="pointer-events-none absolute left-3 top-3 text-slate-400" />
            <input
              value={filters.search}
              onChange={(e) => setFilter("search", e.target.value)}
              placeholder="Candidate name or email"
              className={`${field} pl-9`}
            />
          </span>
        </label>
        <label>
          <span className={caption}>Interested department</span>
          <select className={field} value={filters.departmentId} onChange={(e) => setFilter("departmentId", e.target.value)}>
            <option value="">All departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>{d.name}</option>
            ))}
            <option value="UNASSIGNED">Unassigned</option>
          </select>
        </label>
        <label>
          <span className={caption}>Talent pool status</span>
          <select className={field} value={filters.status} onChange={(e) => setFilter("status", e.target.value)}>
            <option value="">All statuses</option>
            {Object.entries(APPLICATION_STATUSES).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </label>
        <label>
          <span className={caption}>Joined from</span>
          <input type="date" className={field} value={filters.from} max={filters.to || undefined} onChange={(e) => setFilter("from", e.target.value)} />
        </label>
        <label>
          <span className={caption}>Joined to</span>
          <input type="date" className={field} value={filters.to} min={filters.from || undefined} onChange={(e) => setFilter("to", e.target.value)} />
        </label>
        <label>
          <span className={caption}>Invitation</span>
          <select
            className={field}
            value={filters.invitation}
            disabled={!examId}
            title={examId ? undefined : "Available once the exam is saved"}
            onChange={(e) => setFilter("invitation", e.target.value)}
          >
            <option value="">Any invitation status</option>
            <option value="NOT_INVITED">Not invited</option>
            <option value="SENT">Invited</option>
            <option value="PENDING">Sending</option>
            <option value="FAILED">Failed</option>
          </select>
        </label>
        <label>
          <span className={caption}>Sort by</span>
          <select className={field} value={filters.sort} onChange={(e) => setFilter("sort", e.target.value)}>
            {SORTS.map((s) => (
              <option key={s.value} value={s.value}>{s.label}</option>
            ))}
          </select>
        </label>
        <div className="flex flex-wrap items-end gap-2 sm:col-span-2 lg:col-span-4">
          <button type="button" className={`${secondary} h-10 py-0`} disabled={!hasFilters} onClick={() => setFilters(emptyFilters)}>
            <FilterX size={16} /> Clear filters
          </button>
          <button type="button" className={`${secondary} h-10 py-0`} disabled={!list.total || selectingAll} onClick={() => void selectAllMatching()}>
            {selectingAll && <Loader2 size={16} className="animate-spin" />}
            Select all {list.total.toLocaleString()} matching
          </button>
        </div>
      </div>

      {list.error && <p className="mx-6 mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{list.error}</p>}

      <div className="overflow-x-auto">
        <table className={`w-full min-w-[860px] text-left text-sm ${list.loading ? "opacity-60" : ""}`}>
          <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wide text-slate-500">
            <tr>
              <th className="w-12 px-4 py-3">
                <input
                  type="checkbox"
                  aria-label="Select all talent pool candidates on this page"
                  checked={pageAllSelected}
                  disabled={!pageSelectable.length}
                  onChange={togglePage}
                  className="h-4 w-4 accent-primary-600"
                />
              </th>
              <th className="px-3 py-3">Candidate</th>
              <th className="px-3 py-3">Interested department</th>
              <th className="px-3 py-3">Joined on</th>
              <th className="px-3 py-3">Status</th>
              <th className="px-3 py-3">Invitation</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {list.items.map((c) => {
              const selectable = canInvite(c);
              return (
                <tr
                  key={c.id}
                  onClick={() => selectable && toggle(c.id)}
                  className={`${selectable ? "cursor-pointer hover:bg-slate-50" : "bg-slate-50/50 text-slate-400"} ${selected.has(c.id) ? "bg-primary-50/60" : ""}`}
                >
                  <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      aria-label={`Select ${c.user.name}`}
                      checked={selected.has(c.id)}
                      disabled={!selectable}
                      title={selectable ? undefined : "Already invited to this exam"}
                      onChange={() => toggle(c.id)}
                      className="h-4 w-4 accent-primary-600"
                    />
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex items-center gap-3">
                      {c.user.imageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={mediaUrl(c.user.imageUrl)} alt="" className="h-9 w-9 shrink-0 rounded-full object-cover" />
                      ) : (
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary-100 text-sm font-bold text-primary-700">
                          {c.user.name.charAt(0).toUpperCase()}
                        </span>
                      )}
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-slate-900">{c.user.name}</p>
                        <p className="truncate text-xs text-slate-500">{c.user.email}</p>
                      </div>
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-3 py-3">
                    <span className="rounded-lg bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-700">{c.department?.name || "Unassigned"}</span>
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 text-slate-600">{formatDate(c.joinedAt)}</td>
                  <td className="whitespace-nowrap px-3 py-3">
                    <span className={`inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold ring-1 ring-inset ${statusTone(c.status).badge}`}>
                      <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${statusTone(c.status).dot}`} />
                      {APPLICATION_STATUSES[c.status] || c.status}
                    </span>
                  </td>
                  <td className="px-3 py-3">
                    <InvitationBadge invitation={c.invitation} elsewhere={c.invitedElsewhere} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!list.loading && !list.items.length && (
          <p className="px-6 py-12 text-center text-sm text-slate-500">No talent pool candidates match these filters.</p>
        )}
      </div>

      <Pagination
        page={list.page}
        pageSize={list.pageSize}
        total={list.total}
        onPageChange={list.setPage}
        onPageSizeChange={list.setPageSize}
        loading={list.loading}
        label="talent pool candidates"
      />
    </div>
  );
}
