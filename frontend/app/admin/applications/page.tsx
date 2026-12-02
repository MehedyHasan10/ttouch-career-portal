"use client";

import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";

import { API, patch, mediaUrl, request } from "@/lib/api";

import { useAdminData } from "@/components/admin/useAdminData";

import {
  dayEndIso,
  dayStartIso,
  useDebouncedValue,
  usePagedList,
} from "@/components/admin/usePagedList";

import Pagination from "@/components/admin/Pagination";

import { useAction } from "@/components/admin/useAction";

import AdminGate from "@/components/admin/AdminGate";

import ApplicationDetailsModal from "@/components/admin/ApplicationDetailsModal";

import ImageLightbox from "@/components/admin/ImageLightbox";

import { applicationStatuses, Status, type Item } from "@/components/admin/ui";

import toast from "react-hot-toast";

import {
  AlertCircle,
  ArrowDownToLine,
  ArrowUpDown,
  BriefcaseBusiness,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  Eye,
  FileText,
  FilterX,
  Loader2,
  RefreshCw,
  Search,
  Users,
  X,
} from "lucide-react";

const fieldClass =
  "h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-700 outline-none transition focus:border-primary-400 focus:ring-4 focus:ring-primary-50";

const apiBase = API.replace(/\/$/, ""); // Existing API constant is the server origin, e.g. http://localhost:5005

function displayDate(value: unknown) {
  if (typeof value !== "string" || !value) return "—";

  const date = new Date(value);

  return Number.isNaN(date.getTime())
    ? "—"
    : date.toLocaleDateString("en-GB", {
        day: "2-digit",

        month: "short",

        year: "numeric",
      });
}

const sortOptions = [
  { value: "newest", label: "Newest first", sort: "createdAt", order: "desc" },

  { value: "oldest", label: "Oldest first", sort: "createdAt", order: "asc" },

  { value: "name-asc", label: "Name A–Z", sort: "name", order: "asc" },

  { value: "name-desc", label: "Name Z–A", sort: "name", order: "desc" },

  { value: "status", label: "Status", sort: "status", order: "asc" },

  { value: "position", label: "Position", sort: "job", order: "asc" },
] as const;

type SortValue = (typeof sortOptions)[number]["value"];

/** Counts by status of every application matching the filters. */
type ApplicationStats = { stats?: Record<string, number> };

type PreviewState = {
  name: string;

  resumeId: string;

  blobUrl: string | null;

  loading: boolean;
};

export default function Page() {
  // The session user (for AdminGate) and the department dropdown; the
  // applications themselves are loaded a page at a time below.
  const {
    data,
    user,
    loading,
    refresh: refreshDepartments,
  } = useAdminData(["departments"]);

  const [search, setSearch] = useState("");

  const [statusFilter, setStatusFilter] = useState("ALL");

  const [departmentFilter, setDepartmentFilter] = useState("ALL");

  const [shiftFilter, setShiftFilter] = useState("ALL");

  // Shifts candidates have chosen (for the Shift filter).
  const [shiftOptions, setShiftOptions] = useState<{ shifts: { shift: string; count: number }[]; withoutShift: number }>({ shifts: [], withoutShift: 0 });

  useEffect(() => {
    request<{ shifts: { shift: string; count: number }[]; withoutShift: number }>("/admin/applications/shifts")
      .then(setShiftOptions)
      .catch(() => undefined);
  }, []);

  const [fromDate, setFromDate] = useState("");

  const [toDate, setToDate] = useState("");

  const [sortValue, setSortValue] = useState<SortValue>("newest");

  const debouncedSearch = useDebouncedValue(search.trim(), 300);

  const sort =
    sortOptions.find((option) => option.value === sortValue) ?? sortOptions[0];

  const list = usePagedList<Item, ApplicationStats>("/admin/applications", {
    search: debouncedSearch,

    status: statusFilter,

    departmentId: departmentFilter,

    shift: shiftFilter,

    from: dayStartIso(fromDate),

    to: dayEndIso(toDate),

    sort: sort.sort,

    order: sort.order,
  });

  const action = useAction(list.refresh);

  const [preview, setPreview] = useState<PreviewState | null>(null);

  const [detailsApp, setDetailsApp] = useState<Record<string, any> | null>(
    null,
  );

  const [photo, setPhoto] = useState<{ src: string; name: string } | null>(
    null,
  );
  const [portalReady, setPortalReady] = useState(false);
  useEffect(() => setPortalReady(true), []);

  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const applications = list.items;

  const departments = data.departments || [];

  const departmentName = (app: any): string => {
    if (typeof app.job?.department === "string") return app.job.department;

    if (app.job?.department?.name) return app.job.department.name;

    const id = app.job?.departmentId;

    return (
      departments.find(
        (department: any) => String(department.id) === String(id),
      )?.name || "Unassigned"
    );
  };

  const departmentOptions = departments
    .filter((department: any) => department.id && department.name)
    .sort((a: any, b: any) => String(a.name).localeCompare(String(b.name)));

  const hasFilters = Boolean(
    search ||
    fromDate ||
    toDate ||
    statusFilter !== "ALL" ||
    departmentFilter !== "ALL" ||
    shiftFilter !== "ALL",
  );

  // Totals across every page of the filtered set, not just this page.
  const stats = list.response?.stats ?? {};

  const shortlisted = stats.SHORTLISTED ?? 0;

  const interviewing = stats.INTERVIEW ?? 0;

  const hired = stats.HIRED ?? 0;

  // Nothing loaded yet (first request in flight): show a loader, not "no results".
  const firstLoad = list.loading && !list.response;

  function clearFilters() {
    setSearch("");

    setStatusFilter("ALL");

    setDepartmentFilter("ALL");

    setShiftFilter("ALL");

    setFromDate("");

    setToDate("");
  }

  async function updateStage(id: string, status: string) {
    setUpdatingId(id);

    try {
      await action(
        () => patch(`/admin/applications/${id}`, { status }),

        "Application updated",
      );
    } finally {
      setUpdatingId(null);
    }
  }

  // Revoke object URLs on replacement/close and when the page unmounts.

  useEffect(() => {
    return () => {
      if (preview?.blobUrl) URL.revokeObjectURL(preview.blobUrl);
    };
  }, [preview?.blobUrl]);

  const closePreview = useCallback(() => setPreview(null), []);

  useEffect(() => {
    if (!preview) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closePreview();
    };

    window.addEventListener("keydown", onKeyDown);

    return () => window.removeEventListener("keydown", onKeyDown);
  }, [preview !== null, closePreview]);

  async function openPreview(resumeId: string, name: string) {
    setPreview({ name, resumeId, blobUrl: null, loading: true });

    try {
      const response = await fetch(
        `${apiBase}/api/resumes/${encodeURIComponent(resumeId)}/preview`,

        {
          method: "GET",

          credentials: "include",

          headers: { Accept: "application/pdf" },
        },
      );

      if (!response.ok)
        throw new Error(`PDF preview failed (${response.status})`);

      const contentType = response.headers.get("content-type") || "";

      if (!contentType.toLowerCase().includes("application/pdf")) {
        throw new Error(
          "Preview endpoint did not return a PDF. DOCX needs conversion.",
        );
      }

      const blob = await response.blob();

      if (!blob.size) throw new Error("The PDF file is empty");

      const blobUrl = URL.createObjectURL(
        new Blob([blob], { type: "application/pdf" }),
      );

      setPreview((current) => {
        if (!current || current.resumeId !== resumeId) {
          URL.revokeObjectURL(blobUrl);

          return current;
        }

        return { ...current, blobUrl, loading: false };
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Unable to preview CV";

      toast.error(message);

      setPreview((current) =>
        current?.resumeId === resumeId
          ? { ...current, loading: false }
          : current,
      );
    }
  }

  return (
    <AdminGate loading={loading} user={user}>
      <div className="space-y-6 pb-10">
        <section className="relative overflow-hidden rounded-3xl bg-slate-950 px-6 py-8 text-white shadow-xl shadow-slate-200/60 md:px-9">
          <div className="pointer-events-none absolute -right-16 -top-28 h-72 w-72 rounded-full bg-primary-500/20 blur-3xl" />

          <div className="relative flex flex-wrap items-center justify-between gap-5">
            <div>
              <p className="mb-3 text-xs font-bold uppercase tracking-[0.22em] text-primary-300">
                Recruitment / Talent acquisition
              </p>

              <h1 className="text-3xl font-bold tracking-tight md:text-4xl">
                Candidate Applications
              </h1>

              <p className="mt-3 max-w-xl text-sm text-slate-300">
                Review candidates, filter across departments and dates, and
                manage every hiring stage.
              </p>
            </div>

            <button
              type="button"
              onClick={() =>
                void Promise.all([
                  list.refresh(),

                  refreshDepartments().catch((error: unknown) =>
                    toast.error(
                      error instanceof Error
                        ? error.message
                        : "Unable to load departments",
                    ),
                  ),
                ])
              }
              className="inline-flex h-11 items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 text-sm font-semibold text-white transition hover:bg-white/20"
            >
              <RefreshCw size={16} /> Refresh data
            </button>
          </div>
        </section>

        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[
            {
              title: "Matching Applications",

              value: list.total,

              icon: Users,

              color: "bg-indigo-50 text-indigo-700",
            },

            {
              title: "Shortlisted",

              value: shortlisted,

              icon: CheckCircle2,

              color: "bg-sky-50 text-sky-700",
            },

            {
              title: "In Interview",

              value: interviewing,

              icon: BriefcaseBusiness,

              color: "bg-amber-50 text-amber-700",
            },

            {
              title: "Hired",

              value: hired,

              icon: CheckCircle2,

              color: "bg-emerald-50 text-emerald-700",
            },
          ].map(({ title, value, icon: Icon, color }) => (
            <div
              key={title}
              className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div>
                <p className="text-sm font-medium text-slate-500">{title}</p>

                <p
                  className={`mt-2 text-3xl font-bold tracking-tight text-slate-900 transition-opacity ${list.loading ? "opacity-60" : ""}`}
                >
                  {firstLoad ? "—" : value.toLocaleString()}
                </p>
              </div>

              <span
                className={`flex h-12 w-12 items-center justify-center rounded-2xl ${color}`}
              >
                <Icon size={22} />
              </span>
            </div>
          ))}
        </section>

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-5 md:px-7">
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Application Directory
              </h2>

              <p className="mt-1 flex items-center gap-2 text-sm text-slate-500">
                {firstLoad
                  ? "Loading applications…"
                  : `${list.total.toLocaleString()} ${hasFilters ? "matching " : ""}application${list.total === 1 ? "" : "s"}`}

                {list.loading && !firstLoad && (
                  <span className="inline-flex items-center gap-1 text-xs text-primary-600">
                    <Loader2 size={13} className="animate-spin" /> Updating
                  </span>
                )}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {hasFilters && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-primary-700 hover:bg-primary-50"
                >
                  <FilterX size={16} /> Clear filters
                </button>
              )}

              <label className="flex items-center gap-2">
                <span className="flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <ArrowUpDown size={13} /> Sort by
                </span>

                <span className="relative block">
                  <select
                    aria-label="Sort applications"
                    className="h-10 min-w-[170px] appearance-none rounded-xl border border-slate-200 bg-white pl-3 pr-9 text-sm text-slate-700 outline-none transition focus:border-primary-400 focus:ring-4 focus:ring-primary-50"
                    value={sortValue}
                    onChange={(event) =>
                      setSortValue(event.target.value as SortValue)
                    }
                  >
                    {sortOptions.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>

                  <ChevronDown
                    size={16}
                    className="pointer-events-none absolute right-3 top-3 text-slate-400"
                  />
                </span>
              </label>
            </div>
          </div>

          <div className="grid gap-4 border-b border-slate-100 bg-slate-50/70 p-5 md:grid-cols-2 md:p-7 xl:grid-cols-12">
            <label className="block xl:col-span-6">
              <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                Search candidates
              </span>

              <span className="relative block">
                <Search
                  size={17}
                  className="pointer-events-none absolute left-3 top-3.5 text-slate-400"
                />

                <input
                  className={`${fieldClass} pl-10`}
                  placeholder="Name, email, position..."
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </span>
            </label>

            <label className="block xl:col-span-3">
              <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                Department
              </span>

              <span className="relative block">
                <select
                  className={`${fieldClass} appearance-none pr-9`}
                  value={departmentFilter}
                  onChange={(event) => setDepartmentFilter(event.target.value)}
                >
                  <option value="ALL">All departments</option>

                  {departmentOptions.map((department: any) => (
                    <option key={department.id} value={String(department.id)}>
                      {department.name}
                    </option>
                  ))}
                </select>

                <ChevronDown
                  size={16}
                  className="pointer-events-none absolute right-3 top-3.5 text-slate-400"
                />
              </span>
            </label>

            <label className="block xl:col-span-3">
              <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                Status
              </span>

              <span className="relative block">
                <select
                  className={`${fieldClass} appearance-none pr-9`}
                  value={statusFilter}
                  onChange={(event) => setStatusFilter(event.target.value)}
                >
                  <option value="ALL">All statuses</option>

                  {applicationStatuses.map((status) => (
                    <option key={status} value={status}>
                      {status.replaceAll("_", " ")}
                    </option>
                  ))}
                </select>

                <ChevronDown
                  size={16}
                  className="pointer-events-none absolute right-3 top-3.5 text-slate-400"
                />
              </span>
            </label>

            <label className="block xl:col-span-4">
              <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                Shift
              </span>

              <span className="relative block">
                <select
                  className={`${fieldClass} appearance-none pr-9`}
                  value={shiftFilter}
                  onChange={(event) => setShiftFilter(event.target.value)}
                >
                  <option value="ALL">All shifts</option>

                  {shiftOptions.shifts.map(({ shift, count }) => (
                    <option key={shift} value={shift}>
                      {shift} ({count})
                    </option>
                  ))}

                  {shiftOptions.withoutShift > 0 && (
                    <option value="NONE">No shift selected ({shiftOptions.withoutShift})</option>
                  )}
                </select>

                <ChevronDown
                  size={16}
                  className="pointer-events-none absolute right-3 top-3.5 text-slate-400"
                />
              </span>
            </label>

            <label className="block xl:col-span-4">
              <span className="mb-1.5 flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <CalendarDays size={13} /> From date
              </span>

              <input
                type="date"
                className={fieldClass}
                value={fromDate}
                max={toDate || undefined}
                onChange={(event) => setFromDate(event.target.value)}
              />
            </label>

            <label className="block xl:col-span-4">
              <span className="mb-1.5 flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <CalendarDays size={13} /> To date
              </span>

              <input
                type="date"
                className={fieldClass}
                value={toDate}
                min={fromDate || undefined}
                onChange={(event) => setToDate(event.target.value)}
              />
            </label>
          </div>

          {list.error && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 border-b border-rose-100 bg-rose-50 px-5 py-3 text-sm text-rose-700 md:px-7"
            >
              <span className="flex items-center gap-2">
                <AlertCircle size={16} className="shrink-0" />
                {list.error}
              </span>

              <button
                type="button"
                onClick={() => void list.refresh()}
                className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
              >
                <RefreshCw size={14} /> Try again
              </button>
            </div>
          )}

          <div className="overflow-x-auto" aria-busy={list.loading}>
            <table className="w-full min-w-[1100px] text-left text-sm">
              <thead className="bg-white text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <tr>
                  {[
                    "Candidate",

                    "Department",

                    "Position",

                    "Applied On",

                    "Status",

                    "CV Preview",

                    "Actions",
                  ].map((heading) => (
                    <th
                      key={heading}
                      className={`whitespace-nowrap border-b border-slate-100 px-5 py-4 ${heading === "Actions" ? "text-center" : ""}`}
                    >
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>

              {/* Rows of the previous page stay visible (dimmed) until the next arrives. */}
              <tbody
                className={`divide-y divide-slate-100 transition-opacity ${list.loading ? "opacity-60" : ""}`}
              >
                {applications.map((app: any) => {
                  const resumeId = app.resume?.id
                    ? String(app.resume.id)
                    : null;

                  const downloadUrl = resumeId
                    ? `${apiBase}/api/resumes/${encodeURIComponent(resumeId)}/download`
                    : null;

                  const name = app.user?.name || "Candidate";

                  return (
                    <tr
                      key={app.id}
                      className="transition hover:bg-slate-50/80"
                    >
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-3">
                          {app.user?.imageUrl ? (
                            <button
                              type="button"
                              onClick={() =>
                                setPhoto({ src: mediaUrl(app.user.imageUrl), name })
                              }
                              title={`View photo of ${name}`}
                              aria-label={`View photo of ${name}`}
                              className="h-10 w-10 shrink-0 overflow-hidden rounded-xl ring-2 ring-transparent transition hover:ring-primary-300"
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={mediaUrl(app.user.imageUrl)}
                                alt=""
                                className="h-full w-full object-cover"
                              />
                            </button>
                          ) : (
                            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-100 text-sm font-bold text-primary-700">
                              {String(name).charAt(0).toUpperCase()}
                            </span>
                          )}

                          <div>
                            <p className="font-semibold text-slate-900">
                              {name}
                            </p>

                            <p className="max-w-[210px] truncate text-xs text-slate-500">
                              {app.user?.email || "—"}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="whitespace-nowrap px-5 py-4">
                        <span className="whitespace-nowrap rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-slate-700">
                          {departmentName(app)}
                        </span>
                      </td>

                      <td className="px-5 py-4 font-medium text-slate-700">
                        {app.job?.title || "—"}
                      </td>

                      <td className="whitespace-nowrap px-5 py-4 text-slate-600">
                        {displayDate(app.createdAt)}
                      </td>

                      <td className="px-5 py-4">
                        <Status value={app.status || "APPLIED"} />
                      </td>

                      <td className="whitespace-nowrap px-5 py-4">
                        {resumeId ? (
                          <button
                            type="button"
                            onClick={() => void openPreview(resumeId, name)}
                            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-primary-200 bg-primary-50 px-3 py-2 text-xs font-semibold text-primary-700 hover:bg-primary-100"
                          >
                            <Eye size={15} className="shrink-0" /> Preview CV
                          </button>
                        ) : (
                          <span className="text-xs text-slate-400">No CV</span>
                        )}
                      </td>

                      <td className="px-5 py-4">
                        <div className="flex items-center justify-center gap-2">
                          <button
                            type="button"
                            onClick={() => setDetailsApp(app)}
                            title="View application details"
                            aria-label={`View application details for ${name}`}
                            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:border-primary-300 hover:text-primary-700"
                          >
                            <Eye size={17} />
                          </button>

                          {downloadUrl && (
                            <a
                              href={downloadUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="Download CV"
                              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:border-primary-300 hover:text-primary-700"
                            >
                              <ArrowDownToLine size={17} />
                            </a>
                          )}

                          <select
                            aria-label={`Update stage for ${name}`}
                            className="h-10 min-w-[155px] rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-700 outline-none focus:border-primary-400"
                            value={app.status || "APPLIED"}
                            disabled={updatingId === String(app.id)}
                            onChange={(event) =>
                              void updateStage(
                                String(app.id),

                                event.target.value,
                              )
                            }
                          >
                            {applicationStatuses.map((status) => (
                              <option key={status} value={status}>
                                {status.replaceAll("_", " ")}
                              </option>
                            ))}
                          </select>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            {firstLoad && (
              <div className="flex flex-col items-center gap-3 px-6 py-16 text-center text-slate-500">
                <Loader2 size={28} className="animate-spin text-primary-600" />

                <p className="text-sm">Loading applications…</p>
              </div>
            )}

            {!applications.length && !firstLoad && !list.error && (
              <div className="flex flex-col items-center px-6 py-16 text-center">
                <FileText size={32} className="text-slate-300" />

                <p className="mt-3 font-semibold text-slate-800">
                  No matching applications
                </p>

                <p className="mt-1 text-sm text-slate-500">
                  Try changing the search, department, status, or date range.
                </p>

                {hasFilters && (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="mt-4 text-sm font-semibold text-primary-700 hover:underline"
                  >
                    Reset all filters
                  </button>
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
            label="applications"
          />

          <div className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500 md:px-7">
            Candidate data is visible to authorized recruitment staff.
          </div>
        </section>
      </div>

      {portalReady && detailsApp && (
        <ApplicationDetailsModal
          app={detailsApp}
          departmentName={departmentName(detailsApp)}
          onClose={() => setDetailsApp(null)}
        />
      )}

      {portalReady && photo && (
        <ImageLightbox
          src={photo.src}
          alt={photo.name}
          onClose={() => setPhoto(null)}
        />
      )}

      {portalReady &&
        preview &&
        createPortal(
          <div
            className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-950/75 p-3 md:p-8"
            role="dialog"
            aria-modal="true"
            aria-label={`CV preview for ${preview.name}`}
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) closePreview();
            }}
          >
            <div className="flex h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
              <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
                <div>
                  <h3 className="font-bold text-slate-900">CV Preview</h3>

                  <p className="text-xs text-slate-500">{preview.name}</p>
                </div>

                <div className="flex items-center gap-2">
                  {preview.blobUrl && (
                    <a
                      href={preview.blobUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 rounded-lg bg-primary-700 px-3 py-2 text-xs font-semibold text-white hover:bg-primary-800"
                    >
                      <FileText size={15} /> Open PDF
                    </a>
                  )}

                  <button
                    type="button"
                    aria-label="Close preview"
                    onClick={closePreview}
                    className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
                  >
                    <X size={20} />
                  </button>
                </div>
              </div>

              <div className="min-h-0 flex-1 bg-slate-100">
                {preview.loading ? (
                  <div className="flex h-full flex-col items-center justify-center gap-3 text-slate-500">
                    <Loader2
                      className="animate-spin text-primary-600"
                      size={32}
                    />

                    <span>Loading CV preview...</span>
                  </div>
                ) : preview.blobUrl ? (
                  <iframe
                    title={`CV of ${preview.name}`}
                    src={preview.blobUrl}
                    className="h-full w-full border-0"
                  />
                ) : (
                  <div className="flex h-full flex-col items-center justify-center gap-3 text-slate-500">
                    <FileText size={32} />

                    <p>Preview unavailable. Check the PDF preview endpoint.</p>
                  </div>
                )}
              </div>

              <div className="border-t border-slate-200 px-5 py-2 text-xs text-slate-500">
                PDF preview is displayed securely from the authenticated
                response. DOCX preview requires conversion to PDF.
              </div>
            </div>
          </div>,

          document.body,
        )}
    </AdminGate>
  );
}
