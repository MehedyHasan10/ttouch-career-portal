"use client";

import { useEffect, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";

import toast from "react-hot-toast";

import { API } from "@/lib/api";

import { useAdminData } from "@/components/admin/useAdminData";

import { usePagedList, useDebouncedValue } from "@/components/admin/usePagedList";

import Pagination from "@/components/admin/Pagination";

import AdminGate from "@/components/admin/AdminGate";

import {
  ArrowUpDown,
  Building2,
  Check,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from "lucide-react";

type Department = {
  id: string;

  name: string;

  _count?: { jobs?: number; teamMembers?: number };
};

const field =
  "h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-800 outline-none focus:border-primary-400 focus:ring-4 focus:ring-primary-50";

// "<sort key>:<order>", as accepted by GET /api/departments.
const sortOptions = [
  { value: "name:asc", label: "Name (A–Z)" },
  { value: "name:desc", label: "Name (Z–A)" },
  { value: "jobs:desc", label: "Most job posts" },
  { value: "jobs:asc", label: "Fewest job posts" },
  { value: "teamMembers:desc", label: "Most team members" },
  { value: "teamMembers:asc", label: "Fewest team members" },
];

export default function Page() {
  // Only the session is needed here; the directory is paged on the server.
  const { user, loading } = useAdminData([]);

  const [name, setName] = useState("");

  const [search, setSearch] = useState("");

  const debouncedSearch = useDebouncedValue(search.trim(), 300);

  const [sort, setSort] = useState(sortOptions[0].value);

  const [sortKey, sortOrder] = sort.split(":");

  const list = usePagedList<Department, { totalDepartments?: number }>(
    "/departments",
    { search: debouncedSearch, sort: sortKey, order: sortOrder },
  );

  const departments = list.items;

  const refresh = list.refresh;

  const [editing, setEditing] = useState<Department | null>(null);

  const [editName, setEditName] = useState("");

  const [deleting, setDeleting] = useState<Department | null>(null);

  const [busy, setBusy] = useState(false);

  const [portalReady, setPortalReady] = useState(false);

  useEffect(() => {
    setPortalReady(true);
  }, []);

  async function request(
    path: string,

    method: "POST" | "PATCH" | "DELETE",

    body?: { name: string },
  ) {
    const response = await fetch(`${API}/api${path}`, {
      method,

      credentials: "include",

      headers: body ? { "Content-Type": "application/json" } : undefined,

      body: body ? JSON.stringify(body) : undefined,
    });

    if (!response.ok) {
      const result = await response.json().catch(() => ({}));

      throw new Error(result.message || `Request failed (${response.status})`);
    }
  }

  async function createDepartment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (name.trim().length < 2)
      return toast.error("Enter at least 2 characters");

    setBusy(true);

    try {
      await request("/departments", "POST", { name: name.trim() });

      setName("");

      toast.success("Department created");

      await refresh();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Unable to create department",
      );
    } finally {
      setBusy(false);
    }
  }

  async function saveEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!editing || editName.trim().length < 2)
      return toast.error("Enter at least 2 characters");

    setBusy(true);

    try {
      await request(`/departments/${encodeURIComponent(editing.id)}`, "PATCH", {
        name: editName.trim(),
      });

      toast.success("Department updated");

      setEditing(null);

      await refresh();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Unable to update department",
      );
    } finally {
      setBusy(false);
    }
  }

  async function confirmDelete() {
    if (!deleting) return;

    setBusy(true);

    try {
      await request(
        `/departments/${encodeURIComponent(deleting.id)}`,

        "DELETE",
      );

      toast.success("Department deleted");

      setDeleting(null);

      await refresh();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Unable to delete department",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <AdminGate loading={loading} user={user}>
      <div className="space-y-6 pb-12">
        <section className="relative overflow-hidden rounded-3xl bg-slate-950 px-7 py-9 text-white shadow-xl shadow-slate-200/60">
          <div className="pointer-events-none absolute -right-12 -top-24 h-72 w-72 rounded-full bg-primary-500/20 blur-3xl" />

          <div className="relative flex flex-wrap items-center justify-between gap-5">
            <div>
              <p className="text-xs font-bold uppercase tracking-[.22em] text-primary-300">
                Recruitment / Organization
              </p>

              <h1 className="mt-3 text-3xl font-bold tracking-tight md:text-4xl">
                Departments
              </h1>

              <p className="mt-3 text-sm text-slate-300">
                Organize your teams and manage recruitment departments in one
                place.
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

        <section className="grid gap-4 sm:grid-cols-2">
          <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div>
              <p className="text-sm font-medium text-slate-500">
                Total departments
              </p>

              <p className="mt-2 text-3xl font-bold text-slate-900">
                {list.response?.totalDepartments?.toLocaleString() ?? "—"}
              </p>
            </div>

            <span className="rounded-2xl bg-primary-50 p-3 text-primary-700">
              <Building2 size={24} />
            </span>
          </div>

          <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div>
              <p className="text-sm font-medium text-slate-500">
                Matching search
              </p>

              <p className="mt-2 text-3xl font-bold text-slate-900">
                {list.response ? list.total.toLocaleString() : "—"}
              </p>
            </div>

            <span className="rounded-2xl bg-emerald-50 p-3 text-emerald-700">
              <Search size={24} />
            </span>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm md:p-7">
          <div className="mb-5">
            <h2 className="text-lg font-bold text-slate-900">
              Create department
            </h2>

            <p className="mt-1 text-sm text-slate-500">
              Departments can be assigned to jobs and team members.
            </p>
          </div>

          <form
            onSubmit={createDepartment}
            className="flex flex-col gap-3 sm:flex-row"
          >
            <input
              required
              minLength={2}
              maxLength={100}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Engineering, Human Resources, Marketing"
              className={field}
            />

            <button
              disabled={busy}
              type="submit"
              className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-primary-700 px-5 text-sm font-semibold text-white hover:bg-primary-800 disabled:opacity-50"
            >
              <Plus size={17} /> Add department
            </button>
          </form>
        </section>

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 px-6 py-5">
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Department directory
              </h2>

              <p className="mt-1 text-sm text-slate-500">
                Edit names or delete departments without linked records.
              </p>
            </div>

            <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
              <div className="relative w-full sm:w-72">
                <Search
                  size={17}
                  className="absolute left-3 top-3.5 text-slate-400"
                />

                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search departments..."
                  aria-label="Search departments"
                  className={`${field} pl-10`}
                />
              </div>

              <div className="relative w-full sm:w-56">
                <ArrowUpDown
                  size={16}
                  className="pointer-events-none absolute right-3 top-3.5 text-slate-400"
                />

                <select
                  value={sort}
                  onChange={(e) => setSort(e.target.value)}
                  aria-label="Sort departments"
                  title="Sort by"
                  className={`${field} appearance-none pr-10`}
                >
                  {sortOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] table-fixed border-collapse text-sm">
              <colgroup>
                <col className="w-[40%]" />

                <col className="w-[18%]" />

                <col className="w-[18%]" />

                <col className="w-[24%]" />
              </colgroup>

              <thead className="bg-slate-50 text-xs uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-6 py-4 text-left">Department</th>

                  <th className="px-4 py-4 text-center">Job posts</th>

                  <th className="px-4 py-4 text-center">Team members</th>

                  <th className="px-4 py-4 text-center">Actions</th>
                </tr>
              </thead>

              <tbody
                className={`divide-y divide-slate-100 transition-opacity ${list.loading ? "opacity-60" : ""}`}
              >
                {departments.map((d) => (
                  <tr key={d.id} className="hover:bg-slate-50/80">
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        <span className="rounded-xl bg-primary-50 p-2.5 text-primary-700">
                          <Building2 size={18} />
                        </span>

                        <span className="font-semibold text-slate-900">
                          {d.name}
                        </span>
                      </div>
                    </td>

                    <td className="px-4 py-4 text-center font-semibold tabular-nums text-slate-700">
                      {d._count?.jobs ?? "—"}
                    </td>

                    <td className="px-4 py-4 text-center font-semibold tabular-nums text-slate-700">
                      {d._count?.teamMembers ?? "—"}
                    </td>

                    <td className="px-6 py-4">
                      <div className="flex items-center justify-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setEditing(d);

                            setEditName(d.name);
                          }}
                          title="Edit department"
                          aria-label={`Edit ${d.name}`}
                          className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-primary-50 text-primary-700 transition hover:bg-primary-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-600"
                        >
                          <Pencil size={17} />
                        </button>

                        <button
                          type="button"
                          onClick={() => setDeleting(d)}
                          title="Delete department"
                          aria-label={`Delete ${d.name}`}
                          className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-rose-50 text-rose-600 transition hover:bg-rose-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-rose-600"
                        >
                          <Trash2 size={17} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {departments.length === 0 && (
              <div className="px-6 py-14 text-center text-sm text-slate-500">
                {list.loading
                  ? "Loading departments…"
                  : list.error
                    ? `Unable to load departments: ${list.error}`
                    : "No departments found."}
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
            label="departments"
          />
        </section>
      </div>

      {portalReady &&
        editing &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Edit department"
            className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-950/70 p-4"
          >
            <form
              onSubmit={saveEdit}
              className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl"
            >
              <div className="mb-5 flex items-center justify-between">
                <h3 className="text-xl font-bold text-slate-900">
                  Edit department
                </h3>

                <button type="button" onClick={() => !busy && setEditing(null)}>
                  <X size={20} />
                </button>
              </div>

              <label className="mb-2 block text-sm font-semibold text-slate-700">
                Department name
              </label>

              <input
                autoFocus
                required
                minLength={2}
                maxLength={100}
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className={field}
              />

              <div className="mt-6 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => !busy && setEditing(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-sm"
                >
                  Cancel
                </button>

                <button
                  disabled={busy}
                  type="submit"
                  className="inline-flex items-center gap-2 rounded-xl bg-primary-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                >
                  <Check size={16} /> Save changes
                </button>
              </div>
            </form>
          </div>,
          document.body,
        )}

      {portalReady &&
        deleting &&
        createPortal(
          <div
            role="alertdialog"
            aria-modal="true"
            aria-label="Confirm department deletion"
            className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-950/70 p-4"
          >
            <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
              <span className="inline-flex rounded-xl bg-rose-50 p-3 text-rose-700">
                <Trash2 size={24} />
              </span>

              <h3 className="mt-4 text-xl font-bold text-slate-900">
                Delete department?
              </h3>

              <p className="mt-2 text-sm text-slate-600">
                Are you sure you want to delete <strong>{deleting.name}</strong>
                ? This cannot be undone. Departments linked to jobs or team
                members cannot be deleted.
              </p>

              <div className="mt-6 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => !busy && setDeleting(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-sm"
                >
                  Cancel
                </button>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void confirmDelete()}
                  className="rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                >
                  Delete department
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </AdminGate>
  );
}
