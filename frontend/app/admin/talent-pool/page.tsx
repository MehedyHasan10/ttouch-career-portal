"use client";
import { useMemo, useState } from "react";
import { API, mediaUrl, patch } from "@/lib/api";
import { useAdminData } from "@/components/admin/useAdminData";
import { useAction } from "@/components/admin/useAction";
import { applicationStatuses, Status } from "@/components/admin/ui";
import {
  usePagedList,
  useDebouncedValue,
  dayStartIso,
  dayEndIso,
} from "@/components/admin/usePagedList";
import Pagination from "@/components/admin/Pagination";
import AdminGate from "@/components/admin/AdminGate";
import CvPreviewModal, { type PreviewableResume } from "@/components/CvPreviewModal";
import ApplicationDetailsModal from "@/components/admin/ApplicationDetailsModal";
import ImageLightbox from "@/components/admin/ImageLightbox";
import {
  ArrowDownToLine,
  Eye,
  FileText,
  FilterX,
  RefreshCw,
  Search,
  Users,
} from "lucide-react";
type PoolResume = {
  id: string;
  originalName: string;
  mimeType: string;
  isDefault: boolean;
  createdAt: string;
};
// One record per candidate; id/originalName refer to their default CV and
// memberId to the talent pool entry.
type TalentCV = {
  id: string;
  memberId?: string;
  status?: string;
  userId?: string;
  originalName?: string;
  mimeType?: string;
  createdAt?: string;
  joinedAt?: string;
  syncedAt?: string;
  skills?: string[];
  lastDegree?: string | null;
  passingYear?: number | null;
  coverLetter?: string | null;
  resumes?: PoolResume[];
  user?: {
    id?: string;
    name?: string;
    email?: string;
    imageUrl?: string | null;
    phone?: string | null;
    skills?: string | null;
    lastDegree?: string | null;
    passingYear?: number | null;
  };
  departmentId?: string;
  department?: { id?: string; name?: string } | string;
};
type Department = { id: string; name: string };
const field =
  "h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-800 outline-none focus:border-primary-400 focus:ring-4 focus:ring-primary-50";
const SORT_OPTIONS = [
  { value: "syncedAt:desc", label: "Recently updated" },
  { value: "joinedAt:desc", label: "Newest joined" },
  { value: "joinedAt:asc", label: "Oldest joined" },
  { value: "name:asc", label: "Name (A–Z)" },
  { value: "name:desc", label: "Name (Z–A)" },
  { value: "status:asc", label: "Status" },
];
// The department the candidate chose when joining the talent pool.
function getDepartmentNames(cv: TalentCV, departments: Department[]) {
  const direct = cv.department;
  if (direct && typeof direct === "object" && direct.name) return [direct.name];
  if (typeof direct === "string" && direct.trim()) return [direct];
  const found = departments.find((d) => String(d.id) === String(cv.departmentId));
  return found ? [found.name] : ["Unassigned"];
}
export default function Page() {
  // Session and the department list; the pool itself is paged on the server.
  const { data, user, loading, refresh } = useAdminData(["departments"]);
  const departments = (data.departments || []) as Department[];
  const [search, setSearch] = useState("");
  const [departmentFilter, setDepartmentFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [sortBy, setSortBy] = useState(SORT_OPTIONS[0].value);
  const [preview, setPreview] = useState<PreviewableResume | null>(null);
  const [details, setDetails] = useState<TalentCV | null>(null);
  const [photo, setPhoto] = useState<{ src: string; name: string } | null>(null);
  const debouncedSearch = useDebouncedValue(search.trim(), 300);
  const [sortKey, sortOrder] = sortBy.split(":");
  const list = usePagedList<TalentCV, { poolTotal: number }>(
    "/admin/talent-pool",
    {
      search: debouncedSearch,
      departmentId: departmentFilter,
      status: statusFilter,
      from: dayStartIso(dateFrom),
      to: dayEndIso(dateTo),
      sort: sortKey,
      order: sortOrder,
    },
  );
  const action = useAction(list.refresh);
  async function updateStage(memberId: string, status: string) {
    setUpdatingId(memberId);
    try {
      await action(() => patch(`/admin/talent-pool/${memberId}`, { status }), "Talent pool stage updated");
    } finally {
      setUpdatingId(null);
    }
  }
  const records = useMemo(
    () =>
      list.items.map((cv) => ({
        ...cv,
        departmentNames: getDepartmentNames(cv, departments),
      })),
    [list.items, departments],
  );
  const departmentOptions = useMemo(
    () => [...departments].sort((a, b) => a.name.localeCompare(b.name)),
    [departments],
  );
  return (
    <AdminGate loading={loading} user={user}>
      <div className="space-y-6 pb-12">
        <section className="relative overflow-hidden rounded-3xl bg-slate-950 px-7 py-9 text-white shadow-xl shadow-slate-200/60">
          <div className="pointer-events-none absolute -right-12 -top-24 h-72 w-72 rounded-full bg-primary-500/20 blur-3xl" />
          <div className="relative flex flex-wrap items-center justify-between gap-5">
            <div>
              <p className="text-xs font-bold uppercase tracking-[.22em] text-primary-300">
                Recruitment / Candidate database
              </p>
              <h1 className="mt-3 text-3xl font-bold tracking-tight md:text-4xl">
                Talent Pool
              </h1>
              <p className="mt-3 text-sm text-slate-300">
                Search candidate CVs, filter by department, and preview resumes.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                void refresh().catch(() => undefined);
                void list.refresh();
              }}
              className="inline-flex h-11 items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 text-sm font-semibold hover:bg-white/20"
            >
              <RefreshCw size={16} /> Refresh data
            </button>
          </div>
        </section>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div>
              <p className="text-sm text-slate-500">Candidates in pool</p>
              <p className="mt-2 text-3xl font-bold text-slate-900">
                {list.response?.poolTotal ?? 0}
              </p>
            </div>
            <span className="rounded-xl bg-primary-50 p-3 text-primary-700">
              <Users size={24} />
            </span>
          </div>
          <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div>
              <p className="text-sm text-slate-500">Matching results</p>
              <p className="mt-2 text-3xl font-bold text-slate-900">
                {list.total}
              </p>
            </div>
            <span className="rounded-xl bg-emerald-50 p-3 text-emerald-700">
              <FileText size={24} />
            </span>
          </div>
        </div>
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-6 py-5">
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Talent directory
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                Candidates who opted in to be considered for future openings
              </p>
            </div>
            {(search || departmentFilter !== "ALL" || statusFilter !== "ALL" || dateFrom || dateTo) && (
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  setDepartmentFilter("ALL");
                  setStatusFilter("ALL");
                  setDateFrom("");
                  setDateTo("");
                }}
                className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-primary-700 hover:bg-primary-50"
              >
                <FilterX size={16} /> Clear filters
              </button>
            )}
          </div>
          <div className="grid grid-cols-1 gap-4 border-b border-slate-100 bg-slate-50/60 px-6 py-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            <label className="block">
              <span className="mb-2 block text-xs font-bold uppercase tracking-wide text-slate-500">
                Search candidates
              </span>
              <span className="relative block">
                <Search
                  size={17}
                  className="pointer-events-none absolute left-3 top-3.5 text-slate-400"
                />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Name, email, skills, CV name..."
                  className={`${field} pl-10`}
                />
              </span>
            </label>
            <label className="block">
              <span className="mb-2 block text-xs font-bold uppercase tracking-wide text-slate-500">
                Department
              </span>
              <select
                className={field}
                value={departmentFilter}
                onChange={(e) => setDepartmentFilter(e.target.value)}
              >
                <option value="ALL">All departments</option>
                {departmentOptions.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
                <option value="UNASSIGNED">Unassigned</option>
              </select>
            </label>
            <label className="block">
              <span className="mb-2 block text-xs font-bold uppercase tracking-wide text-slate-500">
                Status
              </span>
              <select
                className={field}
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="ALL">All statuses</option>
                {applicationStatuses.map((status) => (
                  <option key={status} value={status}>
                    {status.replaceAll("_", " ")}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
                <span className="mb-2 block text-xs font-bold uppercase tracking-wide text-slate-500">Joined from</span>
                <input type="date" aria-label="Joined from date" value={dateFrom} max={dateTo || undefined}
                  onChange={(e) => setDateFrom(e.target.value)} className={field} />
            </label>
            <label className="block">
                <span className="mb-2 block text-xs font-bold uppercase tracking-wide text-slate-500">Joined to</span>
                <input type="date" aria-label="Joined to date" value={dateTo} min={dateFrom || undefined}
                  onChange={(e) => setDateTo(e.target.value)} className={field} />
            </label>
            <label className="block">
              <span className="mb-2 block text-xs font-bold uppercase tracking-wide text-slate-500">
                Sort by
              </span>
              <select
                className={field}
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
              >
                {SORT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1050px] table-fixed text-sm">
              <colgroup>
                <col className="w-[27%]" />
                <col className="w-[17%]" />
                <col className="w-[14%]" />
                <col className="w-[14%]" />
                <col className="w-[28%]" />
              </colgroup>
              <thead className="bg-slate-50 text-xs uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-6 py-4 text-left">Candidate</th>
                  <th className="px-6 py-4 text-left">Department</th>
                  <th className="px-6 py-4 text-left">Status</th>
                  <th className="px-6 py-4 text-left">CV Preview</th>
                  <th className="px-6 py-4 text-center">Actions</th>
                </tr>
              </thead>
              <tbody
                className={`divide-y divide-slate-100 transition-opacity ${list.loading ? "opacity-60" : ""}`}
              >
                {records.map((cv) => (
                  <tr key={cv.id} className="hover:bg-slate-50/70">
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        {cv.user?.imageUrl ? (
                          <button
                            type="button"
                            onClick={() =>
                              setPhoto({
                                src: mediaUrl(cv.user!.imageUrl!),
                                name: cv.user?.name || "Candidate",
                              })
                            }
                            title={`View photo of ${cv.user?.name || "candidate"}`}
                            aria-label={`View photo of ${cv.user?.name || "candidate"}`}
                            className="h-10 w-10 shrink-0 overflow-hidden rounded-xl ring-2 ring-transparent transition hover:ring-primary-300"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={mediaUrl(cv.user.imageUrl)}
                              alt=""
                              className="h-full w-full object-cover"
                            />
                          </button>
                        ) : (
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-100 text-sm font-bold text-primary-700">
                            {(cv.user?.name || "C").charAt(0).toUpperCase()}
                          </span>
                        )}
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900">
                            {cv.user?.name || "Candidate"}
                          </p>
                          <p className="mt-1 break-all text-xs text-slate-500">
                            {cv.user?.email || "—"}
                          </p>
                          {(cv.user?.phone || cv.user?.lastDegree) && (
                            <p className="mt-1 text-xs text-slate-500">
                              {[cv.user?.phone, cv.user?.lastDegree, cv.user?.passingYear]
                                .filter(Boolean)
                                .join(" · ")}
                            </p>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex flex-wrap gap-1.5">
                        {cv.departmentNames.map((name) => (
                          <span
                            key={name}
                            className="whitespace-nowrap rounded-lg bg-primary-50 px-2.5 py-1 text-xs font-medium text-primary-700"
                          >
                            {name}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <Status value={cv.status || "APPLIED"} />
                    </td>
                    <td className="whitespace-nowrap px-6 py-4">
                      {/* The CV submitted to the talent pool (the row itself is CV-shaped). */}
                      <button
                        type="button"
                        onClick={() => setPreview(cv as PreviewableResume)}
                        title={cv.originalName ? `Preview ${cv.originalName}` : "Preview CV"}
                        className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-primary-200 bg-primary-50 px-3 py-2 text-xs font-semibold text-primary-700 hover:bg-primary-100"
                      >
                        <Eye size={15} className="shrink-0" /> Preview CV
                      </button>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex items-center justify-center gap-2">
                        <button
                          type="button"
                          onClick={() => setDetails(cv)}
                          title="View submission details"
                          aria-label={`View talent pool details for ${cv.user?.name || "candidate"}`}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-primary-50 text-primary-700 hover:bg-primary-100 disabled:opacity-50"
                        >
                          <Eye size={17} />
                        </button>
                        <a
                          href={`${API}/api/resumes/${encodeURIComponent(cv.id)}/download`}
                          title="Download submitted CV"
                          aria-label={`Download CV of ${cv.user?.name || "candidate"}`}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200"
                        >
                          <ArrowDownToLine size={17} />
                        </a>
                        {cv.memberId && (
                          <select
                            aria-label={`Update stage for ${cv.user?.name || "candidate"}`}
                            className="h-9 min-w-[155px] rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-700 outline-none focus:border-primary-400"
                            value={cv.status || "APPLIED"}
                            disabled={updatingId === cv.memberId}
                            onChange={(e) => void updateStage(cv.memberId!, e.target.value)}
                          >
                            {applicationStatuses.map((status) => (
                              <option key={status} value={status}>
                                {status.replaceAll("_", " ")}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {records.length === 0 && (
              <div className="px-6 py-16 text-center text-sm text-slate-500">
                {list.error ? (
                  <span className="text-rose-600">{list.error}</span>
                ) : list.loading ? (
                  "Loading candidates..."
                ) : (
                  "No candidates match your filters."
                )}
              </div>
            )}
          </div>
          <Pagination
            page={list.page}
            pageSize={list.pageSize}
            total={list.total}
            onPageChange={list.setPage}
            onPageSizeChange={list.setPageSize}
            loading={list.loading}
            label="candidates"
          />
        </section>
      </div>
      {details && (
        <ApplicationDetailsModal
          app={{
            user: details.user,
            job: { title: getDepartmentNames(details, departments)[0] },
            createdAt: details.joinedAt,
            skills: details.skills,
            lastDegree: details.lastDegree,
            passingYear: details.passingYear,
            coverLetter: details.coverLetter,
          }}
          departmentName=""
          heading="Talent pool submission"
          positionLabel="Interested department"
          dateLabel="Joined on"
          showShift={false}
          onClose={() => setDetails(null)}
        />
      )}
      {preview && (
        <CvPreviewModal resume={preview} onClose={() => setPreview(null)} />
      )}
      {photo && (
        <ImageLightbox src={photo.src} alt={photo.name} onClose={() => setPhoto(null)} />
      )}
    </AdminGate>
  );
}
