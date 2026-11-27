"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";

import { createPortal } from "react-dom";

import { post, patch, request } from "@/lib/api";
import toast from "react-hot-toast";

import JobDescriptionEditor from "@/components/admin/JobDescriptionEditor";

import JobShiftsEditor from "@/components/admin/JobShiftsEditor";

import JobPreviewModal from "@/components/admin/JobPreviewModal";

import { formatShift, readShifts, validateShifts, type Shift } from "@/lib/shifts";

import { useAdminData } from "@/components/admin/useAdminData";

import { useAction } from "@/components/admin/useAction";

import AdminGate from "@/components/admin/AdminGate";

import { Status, jobStatuses } from "@/components/admin/ui";

import {
  BriefcaseBusiness,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  Clock3,
  FilePlus2,
  FilterX,
  Layers3,
  RefreshCw,
  Search,
  Send,
  SlidersHorizontal,
  Pencil,
  Eye,
  Trash2,
  X,
  AlertTriangle,
} from "lucide-react";

const field =
  "mt-1.5 block h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-800 outline-none transition focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50";

const fieldLabel =
  "block text-xs font-semibold uppercase tracking-wide text-slate-500";

const emptyForm = {
  title: "",

  description: "",

  requirements: "",

  departmentId: "",

  deadline: "",

  salaryMin: "",

  salaryMax: "",

  employmentType: "Full Time",

  shiftsEnabled: false,

  shifts: [] as Shift[],
};

const pageSizes = [5, 10, 20, 50];

function readableDate(value: unknown) {
  if (!value) return "—";

  const date = new Date(String(value));

  return Number.isNaN(date.getTime())
    ? "—"
    : date.toLocaleDateString("en-GB", {
        day: "2-digit",

        month: "short",

        year: "numeric",
      });
}

export default function Page() {
  const { data, user, loading, refresh } = useAdminData([
    "jobs",

    "departments",
  ]);

  const action = useAction(refresh);

  const [form, setForm] = useState(emptyForm);

  const [submitting, setSubmitting] = useState(false);

  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const [search, setSearch] = useState("");

  const [department, setDepartment] = useState("ALL");

  const [status, setStatus] = useState("ALL");

  const [page, setPage] = useState(1);

  const [pageSize, setPageSize] = useState(10);

  const [showForm, setShowForm] = useState(true);

  const [editingId, setEditingId] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<{
    id: string;

    title: string;
  } | null>(null);

  const [deleting, setDeleting] = useState(false);

  const [shiftError, setShiftError] = useState("");

  const [previewJob, setPreviewJob] = useState<Record<string, any> | null>(null);

  const jobs = data.jobs || [];

  const departments = data.departments || [];

  const departmentName = (job: (typeof jobs)[number]) =>
    job.department?.name ||
    departments.find((d) => String(d.id) === String(job.departmentId))?.name ||
    "Unassigned";

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();

    return jobs.filter((job) => {
      const dept = departmentName(job);

      return (
        `${job.title || ""} ${job.description || ""} ${dept}`

          .toLowerCase()

          .includes(term) &&
        (department === "ALL" ||
          String(job.departmentId || job.department?.id) === department) &&
        (status === "ALL" || job.status === status)
      );
    });

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobs, departments, search, department, status]);

  useEffect(() => {
    setPage(1);
  }, [search, department, status, pageSize]);

  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));

  const safePage = Math.min(page, pages);

  const start = (safePage - 1) * pageSize;

  const visibleJobs = filtered.slice(start, start + pageSize);

  const active = jobs.filter((job) => job.status === "PUBLISHED").length;

  const draft = jobs.filter((job) => job.status === "DRAFT").length;

  const closed = jobs.filter((job) => job.status === "CLOSED").length;

  const hasFilters = search || department !== "ALL" || status !== "ALL";

  function startEdit(job: (typeof jobs)[number]) {
    const date = job.deadline ? new Date(String(job.deadline)) : null;

    const localDeadline =
      date && !Number.isNaN(date.getTime())
        ? new Date(date.getTime() - date.getTimezoneOffset() * 60000)

            .toISOString()

            .slice(0, 16)
        : "";

    setForm({
      title: String(job.title || ""),

      description: String(job.description || ""),

      requirements: String(job.requirements || ""),

      departmentId: String(job.departmentId || job.department?.id || ""),

      deadline: localDeadline,

      salaryMin: job.salaryMin == null ? "" : String(job.salaryMin),

      salaryMax: job.salaryMax == null ? "" : String(job.salaryMax),

      employmentType: String(job.employmentType || "Full Time"),

      shiftsEnabled: readShifts(job.shifts).length > 0,

      shifts: readShifts(job.shifts),
    });

    setShiftError("");

    setEditingId(String(job.id));

    setShowForm(true);

    document

      .getElementById("create-job")

      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function cancelEdit() {
    setEditingId(null);

    setShiftError("");

    setForm({ ...emptyForm });
  }

  async function deleteJob() {
    if (!deleteTarget || deleting) return;

    setDeleting(true);

    try {
      await request(
        `/jobs/${encodeURIComponent(String(deleteTarget.id))}`,

        { method: "DELETE" },
      );

      setDeleteTarget(null);

      toast.success("Job deleted successfully");

      await refresh();
    } catch (error) {
      console.error("Delete job failed:", error);

      const message =
        error instanceof Error ? error.message : "Failed to delete job";

      toast.error(message, { id: "delete-job-error" });
    } finally {
      setDeleting(false);
    }
  }

  async function createJob(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const plainDescription = form.description

      .replace(/<[^>]*>/g, " ")

      .replace(/&nbsp;/g, " ")

      .trim();

    if (plainDescription.length < 10) {
      const { default: toast } = await import("react-hot-toast");

      toast.error("Job description must contain at least 10 characters");

      return;
    }

    const min = form.salaryMin === "" ? undefined : Number(form.salaryMin);

    const max = form.salaryMax === "" ? undefined : Number(form.salaryMax);

    if (min !== undefined && max !== undefined && max < min) {
      const { default: toast } = await import("react-hot-toast");

      toast.error("Maximum salary must be at least minimum salary");

      return;
    }

    const deadline = new Date(form.deadline);

    if (Number.isNaN(deadline.getTime()) || deadline <= new Date()) {
      const { default: toast } = await import("react-hot-toast");

      toast.error("Choose a future application deadline");

      return;
    }

    if (form.shiftsEnabled) {
      const problem = validateShifts(form.shifts);

      if (problem) {
        setShiftError(problem);

        toast.error(problem);

        return;
      }
    }

    setShiftError("");

    setSubmitting(true);

    try {
      const payload = {
        title: form.title.trim(),

        description: form.description.trim(),

        requirements: form.requirements.trim() || undefined,

        departmentId: form.departmentId,

        deadline: deadline.toISOString(),

        salaryMin: min,

        salaryMax: max,

        employmentType: form.employmentType.trim() || "Full Time",

        shifts: form.shiftsEnabled
          ? form.shifts.map((shift) => ({ ...shift, name: shift.name.trim() }))
          : [],

        status: "PUBLISHED",
      };

      if (editingId) {
        await patch(`/jobs/${encodeURIComponent(editingId)}`, payload);
      } else {
        await post("/jobs", payload);
      }

      const { default: toast } = await import("react-hot-toast");

      toast.success(
        editingId ? "Job updated successfully" : "Job published successfully",
      );

      setEditingId(null);

      setForm(emptyForm);

      await refresh();
    } catch (error) {
      const { default: toast } = await import("react-hot-toast");

      toast.error(
        error instanceof Error ? error.message : "Unable to save job",
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function changeStatus(id: string, nextStatus: string) {
    setUpdatingId(id);

    try {
      await action(
        () => patch(`/jobs/${id}`, { status: nextStatus }),

        "Job status updated",
      );
    } finally {
      setUpdatingId(null);
    }
  }

  return (
    <AdminGate loading={loading} user={user}>
      <div className="space-y-6 pb-12">
        <section className="relative overflow-hidden rounded-3xl bg-slate-950 px-6 py-8 text-white shadow-xl shadow-slate-200/60 md:px-9">
          <div className="pointer-events-none absolute -right-10 -top-24 h-72 w-72 rounded-full bg-indigo-500/20 blur-3xl" />

          <div className="relative flex flex-wrap items-center justify-between gap-5">
            <div>
              <p className="mb-3 text-xs font-bold uppercase tracking-[0.22em] text-indigo-300">
                Recruitment / Opportunity management
              </p>

              <h1 className="text-3xl font-bold tracking-tight md:text-4xl">
                Job Posts
              </h1>

              <p className="mt-3 max-w-xl text-sm text-slate-300">
                Publish opportunities, manage hiring campaigns and monitor every
                open position.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void refresh()}
                className="inline-flex h-11 items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 text-sm font-semibold hover:bg-white/20"
              >
                <RefreshCw size={16} /> Refresh
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowForm(true);

                  document

                    .getElementById("create-job")

                    ?.scrollIntoView({ behavior: "smooth" });
                }}
                className="inline-flex h-11 items-center gap-2 rounded-xl bg-indigo-500 px-4 text-sm font-semibold hover:bg-indigo-400"
              >
                <FilePlus2 size={17} /> Create job
              </button>
            </div>
          </div>
        </section>

        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[
            {
              label: "Total Job Posts",

              count: jobs.length,

              icon: BriefcaseBusiness,

              tone: "bg-indigo-50 text-indigo-700",
            },

            {
              label: "Published",

              count: active,

              icon: CircleCheck,

              tone: "bg-emerald-50 text-emerald-700",
            },

            {
              label: "Draft",

              count: draft,

              icon: Clock3,

              tone: "bg-amber-50 text-amber-700",
            },

            {
              label: "Closed",

              count: closed,

              icon: Layers3,

              tone: "bg-slate-100 text-slate-600",
            },
          ].map(({ label, count, icon: Icon, tone }) => (
            <div
              key={label}
              className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div>
                <p className="text-sm font-medium text-slate-500">{label}</p>

                <p className="mt-2 text-3xl font-bold tracking-tight text-slate-900">
                  {count}
                </p>
              </div>

              <span
                className={`flex h-12 w-12 items-center justify-center rounded-2xl ${tone}`}
              >
                <Icon size={22} />
              </span>
            </div>
          ))}
        </section>

        <section
          id="create-job"
          className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-5 md:px-7">
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                {editingId ? "Edit Job Post" : "Create Job Post"}
              </h2>

              <p className="mt-1 text-sm text-slate-500">
                {editingId
                  ? "Update the selected recruitment opportunity"
                  : "Create a new recruitment opportunity for all candidates"}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setShowForm((value) => !value)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              {showForm ? "Collapse form" : "Expand form"}
            </button>
          </div>

          {showForm && (
            <form
              onSubmit={(event) => void createJob(event)}
              className="grid gap-5 p-5 md:grid-cols-2 md:p-7"
            >
              <label className={fieldLabel}>
                Job title
                <input
                  required
                  minLength={3}
                  className={field}
                  placeholder="e.g. Senior React Developer"
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                />
              </label>

              <label className={fieldLabel}>
                Department
                <select
                  required
                  className={field}
                  value={form.departmentId}
                  onChange={(e) =>
                    setForm({ ...form, departmentId: e.target.value })
                  }
                >
                  <option value="">Select department</option>

                  {departments.map((d) => (
                    <option key={String(d.id)} value={String(d.id)}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </label>

              <div className="md:col-span-2">
                <label className={fieldLabel}>
                  Job description <span className="text-rose-500">*</span>
                </label>

                <JobDescriptionEditor
                  value={form.description}
                  onChange={(description) =>
                    setForm((previous) => ({ ...previous, description }))
                  }
                  disabled={submitting}
                />
              </div>

              <label className={`${fieldLabel} md:col-span-2`}>
                Requirements (optional)
                <textarea
                  rows={3}
                  className={`${field} h-auto min-h-[96px] py-3`}
                  placeholder="Experience, education, skills and qualifications..."
                  value={form.requirements}
                  onChange={(e) =>
                    setForm({ ...form, requirements: e.target.value })
                  }
                />
              </label>

              <label className={fieldLabel}>
                Minimum salary (BDT)
                <input
                  type="number"
                  min="0"
                  step="1"
                  className={field}
                  placeholder="e.g. 30000"
                  value={form.salaryMin}
                  onChange={(e) =>
                    setForm({ ...form, salaryMin: e.target.value })
                  }
                />
              </label>

              <label className={fieldLabel}>
                Maximum salary (BDT)
                <input
                  type="number"
                  min="0"
                  step="1"
                  className={field}
                  placeholder="e.g. 60000"
                  value={form.salaryMax}
                  onChange={(e) =>
                    setForm({ ...form, salaryMax: e.target.value })
                  }
                />
              </label>

              <label className={fieldLabel}>
                Application deadline
                <span className="relative block">
                  <CalendarDays
                    size={16}
                    className="pointer-events-none absolute right-3 top-5 text-slate-400"
                  />

                  <input
                    required
                    type="datetime-local"
                    className={`${field} pr-10`}
                    value={form.deadline}
                    onChange={(e) =>
                      setForm({ ...form, deadline: e.target.value })
                    }
                  />
                </span>
              </label>

              <label className={fieldLabel}>
                Employment type
                <select
                  className={field}
                  value={form.employmentType}
                  onChange={(e) =>
                    setForm({ ...form, employmentType: e.target.value })
                  }
                >
                  <option>Full Time</option>

                  <option>Part Time</option>

                  <option>Contract</option>

                  <option>Internship</option>

                  <option>Remote</option>

                  <option>Hybrid</option>
                </select>
              </label>

              <div className="md:col-span-2">
                <JobShiftsEditor
                  enabled={form.shiftsEnabled}
                  onEnabledChange={(shiftsEnabled) => {
                    setShiftError("");

                    setForm((prev) => ({ ...prev, shiftsEnabled }));
                  }}
                  shifts={form.shifts}
                  onChange={(shifts) => {
                    setShiftError("");

                    setForm((prev) => ({ ...prev, shifts }));
                  }}
                  error={shiftError}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-5 md:col-span-2">
                <p className="text-xs text-slate-500">
                  Publishing makes the job visible to candidates until its
                  deadline.
                </p>

                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex h-11 items-center gap-2 rounded-xl bg-indigo-700 px-6 text-sm font-semibold text-white hover:bg-indigo-800 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <Send size={16} />{" "}
                  {submitting
                    ? "Saving..."
                    : editingId
                      ? "Save Changes"
                      : "Publish Job"}
                </button>
              </div>
            </form>
          )}
        </section>

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-5 md:px-7">
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Existing Jobs
              </h2>

              <p className="mt-1 text-sm text-slate-500">
                Showing {filtered.length} of {jobs.length} job posts
              </p>
            </div>

            {hasFilters && (
              <button
                type="button"
                onClick={() => {
                  setSearch("");

                  setDepartment("ALL");

                  setStatus("ALL");
                }}
                className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-indigo-700 hover:bg-indigo-50"
              >
                <FilterX size={16} /> Clear filters
              </button>
            )}
          </div>

          <div className="grid gap-4 border-b border-slate-100 bg-slate-50/70 p-5 md:grid-cols-2 md:p-7 xl:grid-cols-12">
            <label className="block xl:col-span-6">
              <span className={fieldLabel}>Search job posts</span>

              <span className="relative block">
                <Search
                  size={17}
                  className="pointer-events-none absolute left-3 top-5 text-slate-400"
                />

                <input
                  className={`${field} pl-10`}
                  placeholder="Search job title, description or department..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </span>
            </label>

            <label className="block xl:col-span-3">
              <span className={fieldLabel}>Department</span>

              <select
                className={field}
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
              >
                <option value="ALL">All departments</option>

                {departments.map((d) => (
                  <option key={String(d.id)} value={String(d.id)}>
                    {d.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="block xl:col-span-3">
              <span className={fieldLabel}>Publication status</span>

              <span className="relative block">
                <SlidersHorizontal
                  size={16}
                  className="pointer-events-none absolute right-3 top-5 text-slate-400"
                />

                <select
                  className={`${field} appearance-none pr-10`}
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                >
                  <option value="ALL">All statuses</option>

                  {jobStatuses.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </span>
            </label>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[950px] text-left text-sm">
              <thead className="bg-white text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <tr>
                  {[
                    "Job title",

                    "Department",

                    "Employment",

                    "Deadline",

                    "Status",

                    "Manage status",

                    "Actions",
                  ].map((h) => (
                    <th
                      key={h}
                      className="whitespace-nowrap border-b border-slate-100 px-5 py-4"
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100">
                {visibleJobs.map((job) => (
                  <tr
                    key={String(job.id)}
                    className="transition hover:bg-slate-50/80"
                  >
                    <td className="px-5 py-4">
                      <p
                        className="max-w-[260px] truncate font-semibold text-slate-900"
                        title={String(job.title || "")}
                      >
                        {job.title}
                      </p>

                      <p className="mt-1 text-xs text-slate-500">
                        {job.createdAt
                          ? `Created ${readableDate(job.createdAt)}`
                          : "Job opportunity"}
                      </p>
                    </td>

                    <td className="px-5 py-4">
                      <span className="rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-slate-700">
                        {departmentName(job)}
                      </span>
                    </td>

                    <td className="px-5 py-4 text-slate-600">
                      {job.employmentType || "—"}

                      {readShifts(job.shifts).length > 0 && (
                        <span
                          className="mt-1 block text-xs text-indigo-700"
                          title={readShifts(job.shifts).map(formatShift).join(", ")}
                        >
                          {readShifts(job.shifts).length} shift
                          {readShifts(job.shifts).length === 1 ? "" : "s"}
                        </span>
                      )}
                    </td>

                    <td className="whitespace-nowrap px-5 py-4 text-slate-600">
                      {readableDate(job.deadline)}
                    </td>

                    <td className="px-5 py-4">
                      <Status value={String(job.status || "DRAFT")} />
                    </td>

                    <td className="px-5 py-4">
                      <select
                        aria-label={`Change status for ${job.title}`}
                        className="h-10 min-w-[155px] rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-700 outline-none focus:border-indigo-400"
                        value={String(job.status || "DRAFT")}
                        disabled={updatingId === String(job.id)}
                        onChange={(e) =>
                          void changeStatus(String(job.id), e.target.value)
                        }
                      >
                        {jobStatuses.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </td>

                    <td className="px-5 py-4">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          title="Preview job"
                          aria-label={`Preview ${job.title}`}
                          onClick={() => setPreviewJob(job)}
                          className="rounded-lg border border-slate-200 bg-white p-2 text-slate-700 hover:border-indigo-200 hover:text-indigo-700"
                        >
                          <Eye size={16} />
                        </button>

                        <button
                          type="button"
                          title="Edit job"
                          onClick={() => startEdit(job)}
                          className="rounded-lg border border-indigo-200 bg-indigo-50 p-2 text-indigo-700"
                        >
                          <Pencil size={16} />
                        </button>

                        <button
                          type="button"
                          title="Delete job"
                          onClick={() =>
                            setDeleteTarget({
                              id: String(job.id),

                              title: String(job.title),
                            })
                          }
                          className="rounded-lg border border-rose-200 bg-rose-50 p-2 text-rose-700"
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {!filtered.length && (
              <div className="flex flex-col items-center px-6 py-16 text-center">
                <BriefcaseBusiness size={32} className="text-slate-300" />

                <p className="mt-3 font-semibold text-slate-800">
                  No matching job posts
                </p>

                <p className="mt-1 text-sm text-slate-500">
                  Create a job or adjust the search and filters.
                </p>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 bg-slate-50/60 px-5 py-4 md:px-7">
            <p className="text-xs text-slate-500">
              {filtered.length
                ? `Showing ${start + 1}–${Math.min(start + pageSize, filtered.length)} of ${filtered.length} jobs`
                : "Showing 0 jobs"}
            </p>

            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 text-xs text-slate-600">
                Rows per page
                <select
                  className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs"
                  value={pageSize}
                  onChange={(e) => setPageSize(Number(e.target.value))}
                >
                  {pageSizes.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>

              <span className="text-xs font-semibold text-slate-600">
                Page {safePage} of {pages}
              </span>

              <button
                type="button"
                aria-label="Previous page"
                disabled={safePage <= 1}
                onClick={() => setPage((n) => Math.max(1, n - 1))}
                className="rounded-lg border border-slate-200 bg-white p-2 text-slate-700 hover:bg-slate-100 disabled:opacity-40"
              >
                <ChevronLeft size={17} />
              </button>

              <button
                type="button"
                aria-label="Next page"
                disabled={safePage >= pages}
                onClick={() => setPage((n) => Math.min(pages, n + 1))}
                className="rounded-lg border border-slate-200 bg-white p-2 text-slate-700 hover:bg-slate-100 disabled:opacity-40"
              >
                <ChevronRight size={17} />
              </button>
            </div>
          </div>
        </section>
      </div>

      {previewJob && (
        <JobPreviewModal
          job={previewJob}
          departmentName={departmentName(previewJob)}
          onClose={() => setPreviewJob(null)}
          onEdit={() => {
            const job = previewJob;

            setPreviewJob(null);

            startEdit(job);
          }}
        />
      )}

      {deleteTarget &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="fixed inset-0 z-[9999] flex items-center justify-center p-4"
            role="presentation"
          >
            <button
              type="button"
              aria-label="Close delete confirmation"
              className="absolute inset-0 bg-slate-950/70"
              onClick={() => !deleting && setDeleteTarget(null)}
            />

            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="delete-job-title"
              className="relative z-10 w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl"
            >
              <div className="mb-4 flex items-start justify-between">
                <span className="rounded-xl bg-rose-50 p-3 text-rose-600">
                  <AlertTriangle size={22} />
                </span>

                <button
                  type="button"
                  aria-label="Close dialog"
                  disabled={deleting}
                  onClick={() => setDeleteTarget(null)}
                  className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-50"
                >
                  <X size={18} />
                </button>
              </div>

              <h2
                id="delete-job-title"
                className="text-xl font-bold text-slate-900"
              >
                Delete job post?
              </h2>

              <p className="mt-2 text-sm leading-6 text-slate-600">
                Are you sure you want to delete{" "}
                <strong>{deleteTarget.title}</strong>? This action cannot be
                undone.
              </p>

              <div className="mt-6 flex justify-end gap-3">
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => setDeleteTarget(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  Cancel
                </button>

                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => void deleteJob()}
                  className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                >
                  <Trash2 size={16} />

                  {deleting ? "Deleting..." : "Delete job"}
                </button>
              </div>
            </div>
          </div>,

          document.body,
        )}
    </AdminGate>
  );
}
