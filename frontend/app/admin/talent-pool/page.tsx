"use client";
import { useEffect, useMemo, useState } from "react";
import { API } from "@/lib/api";
import { useAdminData } from "@/components/admin/useAdminData";
import AdminGate from "@/components/admin/AdminGate";
import CvPreviewModal, { type PreviewableResume } from "@/components/CvPreviewModal";
import {
  ArrowDownToLine,
  ChevronLeft,
  ChevronRight,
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
// One record per candidate; id/originalName refer to their default CV.
type TalentCV = {
  id: string;
  userId?: string;
  originalName?: string;
  mimeType?: string;
  createdAt?: string;
  joinedAt?: string;
  syncedAt?: string;
  resumes?: PoolResume[];
  user?: {
    id?: string;
    name?: string;
    email?: string;
    phone?: string | null;
    skills?: string | null;
    lastDegree?: string | null;
    passingYear?: number | null;
  };
  departmentId?: string;
  department?: { id?: string; name?: string } | string;
};
type Department = { id: string; name: string };
type Application = {
  userId?: string;
  user?: { id?: string; email?: string };
  job?: { departmentId?: string; department?: { name?: string } | string };
};
const field =
  "h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-800 outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50";
function getDepartmentNames(
  cv: TalentCV,
  apps: Application[],
  departments: Department[],
) {
  const names = new Set<string>();
  const direct = cv.department;
  if (typeof direct === "string" && direct.trim()) names.add(direct);
  if (direct && typeof direct === "object" && direct.name)
    names.add(direct.name);
  if (cv.departmentId) {
    const found = departments.find(
      (d) => String(d.id) === String(cv.departmentId),
    );
    if (found) names.add(found.name);
  }
  // A resume has no inherent department in the current API. Infer only from
  // actual applications submitted by the same candidate, not from a guess.
  for (const app of apps) {
    const sameUser =
      cv.userId && app.userId && String(cv.userId) === String(app.userId);
    const sameNestedId =
      cv.user?.id && app.user?.id && String(cv.user.id) === String(app.user.id);
    const sameEmail =
      cv.user?.email &&
      app.user?.email &&
      cv.user.email.toLowerCase() === app.user.email.toLowerCase();
    if (!sameUser && !sameNestedId && !sameEmail) continue;
    const department = app.job?.department;
    if (typeof department === "string" && department) names.add(department);
    if (department && typeof department === "object" && department.name)
      names.add(department.name);
    if (app.job?.departmentId) {
      const found = departments.find(
        (d) => String(d.id) === String(app.job?.departmentId),
      );
      if (found) names.add(found.name);
    }
  }
  return names.size ? Array.from(names).sort() : ["Unassigned"];
}
export default function Page() {
  const { data, user, loading, refresh } = useAdminData([
    "pool",
    "applications",
    "departments",
  ]);
  const pool = (data.pool || []) as TalentCV[];
  const apps = (data.applications || []) as Application[];
  const departments = (data.departments || []) as Department[];
  const [search, setSearch] = useState("");
  const [departmentFilter, setDepartmentFilter] = useState("ALL");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [pageSize, setPageSize] = useState(10);
  const [page, setPage] = useState(1);
  const [preview, setPreview] = useState<PreviewableResume | null>(null);
  const records = useMemo(
    () =>
      pool.map((cv) => ({
        ...cv,
        departmentNames: getDepartmentNames(cv, apps, departments),
      })),
    [pool, apps, departments],
  );
  const departmentOptions = useMemo(
    () =>
      Array.from(
        new Set([
          ...departments.map((d) => d.name),
          ...records.flatMap((r) => r.departmentNames),
        ]),
      )
        .filter(Boolean)
        .sort(),
    [departments, records],
  );
  const filtered = useMemo(
    () =>
      records.filter((cv) => {
        const term = [
          cv.user?.name,
          cv.user?.email,
          cv.user?.phone,
          cv.user?.skills,
          cv.user?.lastDegree,
          ...(cv.resumes || []).map((r) => r.originalName),
          ...cv.departmentNames,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        // Date filters apply to the candidate's most recent CV upload.
        const latest = (cv.resumes || [])
          .map((r) => r.createdAt)
          .concat(cv.createdAt || [])
          .sort()
          .pop();
        const day = latest ? latest.slice(0, 10) : "";
        return (
          term.includes(search.trim().toLowerCase()) &&
          (departmentFilter === "ALL" ||
            cv.departmentNames.includes(departmentFilter)) &&
          (!dateFrom || (day && day >= dateFrom)) &&
          (!dateTo || (day && day <= dateTo))
        );
      }),
    [records, search, departmentFilter, dateFrom, dateTo],
  );
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, pages);
  const visible = filtered.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize,
  );
  useEffect(() => {
    setPage(1);
  }, [search, departmentFilter, dateFrom, dateTo, pageSize]);
  return (
    <AdminGate loading={loading} user={user}>
      <div className="space-y-6 pb-12">
        <section className="relative overflow-hidden rounded-3xl bg-slate-950 px-7 py-9 text-white shadow-xl shadow-slate-200/60">
          <div className="pointer-events-none absolute -right-12 -top-24 h-72 w-72 rounded-full bg-indigo-500/20 blur-3xl" />
          <div className="relative flex flex-wrap items-center justify-between gap-5">
            <div>
              <p className="text-xs font-bold uppercase tracking-[.22em] text-indigo-300">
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
              onClick={() => void refresh()}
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
                {pool.length}
              </p>
            </div>
            <span className="rounded-xl bg-indigo-50 p-3 text-indigo-700">
              <Users size={24} />
            </span>
          </div>
          <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div>
              <p className="text-sm text-slate-500">Matching results</p>
              <p className="mt-2 text-3xl font-bold text-slate-900">
                {filtered.length}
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
                One record per candidate, synced with their profile and uploaded CVs
              </p>
            </div>
            {(search || departmentFilter !== "ALL" || dateFrom || dateTo) && (
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  setDepartmentFilter("ALL");
                  setDateFrom("");
                  setDateTo("");
                }}
                className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-indigo-700 hover:bg-indigo-50"
              >
                <FilterX size={16} /> Clear filters
              </button>
            )}
          </div>
          <div className="grid grid-cols-1 gap-4 border-b border-slate-100 bg-slate-50/60 px-6 py-5 sm:grid-cols-2 xl:grid-cols-4">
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
                {departmentOptions.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
                <span className="mb-2 block text-xs font-bold uppercase tracking-wide text-slate-500">From date</span>
                <input type="date" aria-label="From date" value={dateFrom} max={dateTo || undefined}
                  onChange={(e) => setDateFrom(e.target.value)} className={field} />
            </label>
            <label className="block">
                <span className="mb-2 block text-xs font-bold uppercase tracking-wide text-slate-500">To date</span>
                <input type="date" aria-label="To date" value={dateTo} min={dateFrom || undefined}
                  onChange={(e) => setDateTo(e.target.value)} className={field} />
            </label>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[850px] table-fixed text-sm">
              <colgroup>
                <col className="w-[29%]" />
                <col className="w-[23%]" />
                <col className="w-[28%]" />
                <col className="w-[20%]" />
              </colgroup>
              <thead className="bg-slate-50 text-xs uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-6 py-4 text-left">Candidate</th>
                  <th className="px-6 py-4 text-left">Department</th>
                  <th className="px-6 py-4 text-left">CVs</th>
                  <th className="px-6 py-4 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visible.map((cv) => (
                  <tr key={cv.id} className="hover:bg-slate-50/70">
                    <td className="px-6 py-4">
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
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex flex-wrap gap-1.5">
                        {cv.departmentNames.map((name) => (
                          <span
                            key={name}
                            className="rounded-lg bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700"
                          >
                            {name}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <ul className="space-y-1">
                        {(cv.resumes || []).map((resume) => (
                          <li key={resume.id}>
                            <button
                              type="button"
                              onClick={() => setPreview(resume)}
                              title={`Preview ${resume.originalName}`}
                              className="flex w-full items-center gap-2 text-left text-slate-700 hover:text-indigo-700"
                            >
                              <FileText
                                size={16}
                                className="shrink-0 text-indigo-600"
                              />
                              <span className="truncate">{resume.originalName}</span>
                              {resume.isDefault && (
                                <span className="shrink-0 rounded bg-emerald-50 px-1.5 text-[10px] font-semibold text-emerald-700">
                                  Default
                                </span>
                              )}
                            </button>
                          </li>
                        ))}
                      </ul>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex items-center justify-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setPreview({
                              id: cv.id,
                              originalName: cv.originalName || "CV",
                              mimeType: cv.mimeType,
                            })
                          }
                          title="Preview default CV"
                          aria-label={`Preview CV of ${cv.user?.name || "candidate"}`}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
                        >
                          <Eye size={17} />
                        </button>
                        <a
                          href={`${API}/api/resumes/${encodeURIComponent(cv.id)}/download`}
                          title="Download default CV"
                          aria-label={`Download CV of ${cv.user?.name || "candidate"}`}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200"
                        >
                          <ArrowDownToLine size={17} />
                        </a>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {filtered.length === 0 && (
              <div className="px-6 py-16 text-center text-sm text-slate-500">
                No candidates match your filters.
              </div>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/50 px-6 py-4 text-sm text-slate-500">
            <span>
              Showing {filtered.length ? (currentPage - 1) * pageSize + 1 : 0}–
              {Math.min(currentPage * pageSize, filtered.length)} of{" "}
              {filtered.length}
            </span>
            <div className="flex items-center gap-3">
              <label className="flex items-center gap-2">
                Rows{" "}
                <select
                  aria-label="Rows per page"
                  value={pageSize}
                  onChange={(e) => setPageSize(Number(e.target.value))}
                  className="rounded-lg border border-slate-200 bg-white px-2 py-2"
                >
                  {[5, 10, 20, 50].map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                disabled={currentPage === 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                aria-label="Previous page"
                className="rounded-lg border border-slate-200 p-2 disabled:opacity-40"
              >
                <ChevronLeft size={17} />
              </button>
              <span>
                Page {currentPage} of {pages}
              </span>
              <button
                type="button"
                disabled={currentPage >= pages}
                onClick={() => setPage((p) => Math.min(pages, p + 1))}
                aria-label="Next page"
                className="rounded-lg border border-slate-200 p-2 disabled:opacity-40"
              >
                <ChevronRight size={17} />
              </button>
            </div>
          </div>
        </section>
      </div>
      {preview && (
        <CvPreviewModal resume={preview} onClose={() => setPreview(null)} />
      )}
    </AdminGate>
  );
}
