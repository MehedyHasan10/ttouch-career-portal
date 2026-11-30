"use client";

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import toast from "react-hot-toast";
import {
  Ban,
  Eye,
  EyeOff,
  LogOut,
  MonitorSmartphone,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  UserCheck,
  UsersRound,
  X,
} from "lucide-react";
import { patch, post, request } from "@/lib/api";
import { useSession } from "@/lib/session";
import DeviceSummary, { formatDateTime, timeAgo, type DeviceSession } from "@/components/admin/DeviceSummary";
import Pagination from "@/components/admin/Pagination";
import { toQuery, useDebouncedValue, usePagedList, type PageResponse } from "@/components/admin/usePagedList";

type Role = "ADMIN" | "HR" | "REVIEWER" | "CANDIDATE";

type User = {
  id: string;
  name: string;
  email: string;
  role: Role;
  phone?: string | null;
  createdAt: string;
  bannedAt?: string | null;
  banReason?: string | null;
  lastSeenAt?: string | null;
  sessions: DeviceSession[];
  _count?: { applications?: number };
};

type StaffForm = { name: string; email: string; password: string; role: Exclude<Role, "CANDIDATE"> };

const ROLE_LABELS: Record<Role, string> = {
  ADMIN: "Admin",
  HR: "HR",
  REVIEWER: "Reviewer",
  CANDIDATE: "Candidate",
};

const ROLE_STYLES: Record<Role, string> = {
  ADMIN: "bg-indigo-50 text-indigo-700",
  HR: "bg-sky-50 text-sky-700",
  REVIEWER: "bg-amber-50 text-amber-700",
  CANDIDATE: "bg-slate-100 text-slate-700",
};

const STAFF_ROLES: StaffForm["role"][] = ["ADMIN", "HR", "REVIEWER"];

type Tab = "CANDIDATES" | "STAFF";

const TABS: { id: Tab; label: string; icon: typeof UsersRound }[] = [
  { id: "CANDIDATES", label: "Candidates", icon: UsersRound },
  { id: "STAFF", label: "Admins & Staff", icon: ShieldCheck },
];

type StatusFilter = "ALL" | "ACTIVE" | "SUSPENDED" | "ONLINE";

// Extras of the paginated /admin/users response. `counts` are the tab badges;
// `stats` cover the whole tab, ignoring search and filters.
type UsersExtra = {
  tab: Tab;
  counts: Record<Tab, number>;
  stats: { total: number; online: number; suspended: number; admins?: number; applied?: number };
};

const SORT_OPTIONS = [
  { value: "createdAt:desc", label: "Newest first" },
  { value: "createdAt:asc", label: "Oldest first" },
  { value: "name:asc", label: "Name A–Z" },
  { value: "name:desc", label: "Name Z–A" },
  { value: "email:asc", label: "Email A–Z" },
  { value: "email:desc", label: "Email Z–A" },
  { value: "lastSeen:desc", label: "Recently active" },
  { value: "lastSeen:asc", label: "Least recently active" },
] as const;

type SortOption = (typeof SORT_OPTIONS)[number]["value"];

const field =
  "h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-800 outline-none focus:border-primary-400 focus:ring-4 focus:ring-primary-50";

const iconButton =
  "inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:border-primary-200 hover:text-primary-700 disabled:opacity-40";

// Rendered into <body> so the overlay covers the whole window, including the
// admin sidebar and sticky header, and the page behind it can't scroll.
function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClose]);

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
      <button type="button" aria-label="Close" onClick={onClose} className="absolute inset-0 bg-slate-950/50" />
      <div role="dialog" aria-modal="true" aria-label={title}
        className="relative max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
        <div className="mb-5 flex items-center justify-between gap-3">
          <h2 className="text-lg font-bold text-slate-900">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100">
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

function StaffFormModal({ user, onClose, onSaved }: { user: User | null; onClose: () => void; onSaved: () => void }) {
  const isCandidate = user?.role === "CANDIDATE";
  const [values, setValues] = useState<StaffForm>({
    name: user?.name || "",
    email: user?.email || "",
    password: "",
    role: user && user.role !== "CANDIDATE" ? user.role : "ADMIN",
  });
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (values.name.trim().length < 2) return toast.error("Enter a name");
    if (!/^\S+@\S+\.\S+$/.test(values.email.trim())) return toast.error("Enter a valid email");
    if ((!user || values.password) && values.password.length < 8)
      return toast.error("Password must be at least 8 characters");

    setBusy(true);
    try {
      const body = {
        name: values.name.trim(),
        email: values.email.trim(),
        ...(values.password ? { password: values.password } : {}),
        ...(isCandidate ? {} : { role: values.role }),
      };
      if (user) await patch(`/admin/users/${user.id}`, body);
      else await post("/admin/users", body);
      toast.success(user ? "User updated" : "Account created");
      onSaved();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to save");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={user ? `Edit ${user.name}` : "Add staff account"} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <label className="block text-sm font-semibold text-slate-700">
          Full name
          <input className={`${field} mt-1.5`} value={values.name} disabled={busy}
            onChange={(e) => setValues({ ...values, name: e.target.value })} />
        </label>
        <label className="block text-sm font-semibold text-slate-700">
          Email address
          <input type="email" className={`${field} mt-1.5`} value={values.email} disabled={busy}
            onChange={(e) => setValues({ ...values, email: e.target.value })} />
        </label>
        {!isCandidate && (
          <label className="block text-sm font-semibold text-slate-700">
            Role
            <select className={`${field} mt-1.5`} value={values.role} disabled={busy}
              onChange={(e) => setValues({ ...values, role: e.target.value as StaffForm["role"] })}>
              {STAFF_ROLES.map((r) => (
                <option key={r} value={r}>{ROLE_LABELS[r]}</option>
              ))}
            </select>
            <span className="mt-1 block text-xs font-normal text-slate-500">
              Admins can manage users; HR and Reviewers cannot.
            </span>
          </label>
        )}
        <label className="block text-sm font-semibold text-slate-700">
          {user ? "New password (optional)" : "Password"}
          <div className="relative mt-1.5">
            <input type={showPassword ? "text" : "password"} autoComplete="new-password"
              className={`${field} pr-11`} value={values.password} disabled={busy}
              placeholder={user ? "Leave blank to keep the current password" : "At least 8 characters"}
              onChange={(e) => setValues({ ...values, password: e.target.value })} />
            <button type="button" onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              className="absolute right-3 top-2.5 p-1 text-slate-500 hover:text-primary-700">
              {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          </div>
          {user && (
            <span className="mt-1 block text-xs font-normal text-slate-500">
              Setting a new password signs this user out of all devices.
            </span>
          )}
        </label>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} disabled={busy}
            className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">
            Cancel
          </button>
          <button type="submit" disabled={busy}
            className="inline-flex items-center gap-2 rounded-xl bg-primary-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-primary-800 disabled:opacity-50">
            {busy && <RefreshCw size={15} className="animate-spin" />}
            {user ? "Save changes" : "Create account"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export default function UsersPage() {
  const { user: me, loading: sessionLoading } = useSession();
  const [tab, setTab] = useState<Tab>("CANDIDATES");
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<"ALL" | StaffForm["role"]>("ALL");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [sort, setSort] = useState<SortOption>("createdAt:desc");
  const [editing, setEditing] = useState<User | null | "new">(null);
  const [devices, setDevices] = useState<User | null>(null);
  const [banning, setBanning] = useState<User | null>(null);
  const [banReason, setBanReason] = useState("");
  const [deleting, setDeleting] = useState<User | null>(null);
  const [busy, setBusy] = useState(false);

  const isAdmin = me?.role === "ADMIN";
  const isStaffTab = tab === "STAFF";
  const debouncedSearch = useDebouncedValue(search.trim());
  const [sortKey, order] = sort.split(":");

  const { response, page, pageSize, setPage, setPageSize, loading, error, refresh } = usePagedList<User, UsersExtra>(
    "/admin/users",
    {
      tab,
      search: debouncedSearch,
      role: isStaffTab ? roleFilter : undefined,
      status: statusFilter,
      sort: sortKey,
      order,
    },
    { enabled: isAdmin },
  );

  useEffect(() => {
    if (error) toast.error(error);
  }, [error]);

  // The loaded page, once it belongs to the selected tab (not the previous one).
  const current = response?.tab === tab ? response : null;
  const visible = current?.items ?? [];

  // Keep the open devices dialog in sync after a refresh. A user who has left
  // the current page (e.g. signed out while filtering "Signed in now") is
  // looked up by email.
  const devicesId = devices?.id;
  const devicesEmail = devices?.email;
  const devicesTab: Tab = devices?.role === "CANDIDATE" ? "CANDIDATES" : "STAFF";
  useEffect(() => {
    if (!response || !devicesId) return;
    const fresh = response.items.find((u) => u.id === devicesId);
    if (fresh) {
      setDevices(fresh);
      return;
    }
    let cancelled = false;
    request<PageResponse<User>>(
      `/admin/users?${toQuery({ tab: devicesTab, search: devicesEmail, page: 1, pageSize: 50 })}`,
    )
      .then((result) => {
        if (!cancelled) setDevices(result.items.find((u) => u.id === devicesId) || null);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
    // Only a new response should refresh the dialog.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [response]);

  const counts = response?.counts;
  const stats: { label: string; value?: number }[] = [
    { label: isStaffTab ? "Staff accounts" : "Candidates", value: current?.stats.total },
    isStaffTab
      ? { label: "Admins", value: current?.stats.admins }
      : { label: "Applied to a job", value: current?.stats.applied },
    { label: "Signed in now", value: current?.stats.online },
    { label: "Suspended", value: current?.stats.suspended },
  ];

  async function run(action: () => Promise<unknown>, message: string) {
    setBusy(true);
    try {
      await action();
      toast.success(message);
      await refresh();
      return true;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Action failed");
      return false;
    } finally {
      setBusy(false);
    }
  }

  if (sessionLoading) return <div className="rounded-xl bg-white p-8 text-slate-600">Loading…</div>;
  if (!isAdmin)
    return <div className="rounded-xl bg-white p-8 text-slate-600">Administrator access is required to manage users.</div>;

  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Users</h1>
          <p className="mt-1 text-sm text-slate-500">
            {isStaffTab
              ? "Admin, HR and Reviewer accounts. Staff can be signed in on several devices."
              : "Candidate accounts. Each candidate can be signed in on one device at a time."}
          </p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => void refresh()} className={iconButton} aria-label="Refresh">
            <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
          </button>
          {isStaffTab && (
            <button type="button" onClick={() => setEditing("new")}
              className="inline-flex items-center gap-2 rounded-xl bg-primary-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-800">
              <Plus size={17} /> Add staff
            </button>
          )}
        </div>
      </section>

      <div role="tablist" aria-label="Account type" className="flex gap-1 border-b border-slate-200">
        {TABS.map(({ id, label, icon: Icon }) => {
          const selected = tab === id;
          return (
            <button key={id} type="button" role="tab" aria-selected={selected}
              onClick={() => { setTab(id); setRoleFilter("ALL"); }}
              className={`-mb-px inline-flex items-center gap-2 border-b-2 px-4 py-3 text-sm font-semibold transition-colors ${
                selected ? "border-primary-600 text-primary-700" : "border-transparent text-slate-500 hover:text-slate-800"
              }`}>
              <Icon size={17} />
              {label}
              <span className={`rounded-full px-2 py-0.5 text-xs ${selected ? "bg-primary-50 text-primary-700" : "bg-slate-100 text-slate-600"}`}>
                {counts?.[id] ?? "–"}
              </span>
            </button>
          );
        })}
      </div>

      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-semibold text-slate-500">{s.label}</p>
            <p className="mt-1 text-2xl font-bold text-slate-900">{s.value ?? "–"}</p>
          </div>
        ))}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className={`grid gap-3 border-b border-slate-100 p-4 ${
          isStaffTab
            ? "md:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_160px_170px_200px]"
            : "md:grid-cols-[minmax(0,1fr)_180px_200px]"
        }`}>
          <label className="relative">
            <span className="sr-only">Search {isStaffTab ? "staff" : "candidates"}</span>
            <Search size={16} className="pointer-events-none absolute left-3.5 top-3.5 text-slate-400" />
            <input value={search} onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name, email or phone" className={`${field} pl-10`} />
          </label>
          {isStaffTab && (
            <select aria-label="Filter by role" value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value as typeof roleFilter)} className={field}>
              <option value="ALL">All roles</option>
              {STAFF_ROLES.map((r) => (
                <option key={r} value={r}>{ROLE_LABELS[r]}</option>
              ))}
            </select>
          )}
          <select aria-label="Filter by status" value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)} className={field}>
            <option value="ALL">All statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="SUSPENDED">Suspended</option>
            <option value="ONLINE">Signed in now</option>
          </select>
          <select aria-label="Sort by" title="Sort by" value={sort}
            onChange={(e) => setSort(e.target.value as SortOption)} className={field}>
            {SORT_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </div>

        {!current ? (
          <p className="p-10 text-center text-sm text-slate-500">
            {error && !loading ? "Unable to load users." : "Loading users…"}
          </p>
        ) : !visible.length ? (
          <p className="p-10 text-center text-sm text-slate-500">No users match your filters.</p>
        ) : (
          <div className={`overflow-x-auto transition-opacity ${loading ? "opacity-60" : ""}`} aria-busy={loading}>
            <table className="w-full min-w-[900px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">User</th>
                  <th className="px-4 py-3 font-semibold">{isStaffTab ? "Role" : "Applications"}</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold">Device</th>
                  <th className="px-4 py-3 font-semibold">Joined</th>
                  <th className="px-4 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visible.map((u) => {
                  const self = u.id === me?.id;
                  const device = u.sessions[0];
                  return (
                    <tr key={u.id} className="align-top hover:bg-slate-50/60">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">
                          {u.name} {self && <span className="text-xs font-medium text-slate-400">(you)</span>}
                        </p>
                        <p className="break-all text-xs text-slate-500">{u.email}</p>
                        {u.phone && <p className="text-xs text-slate-400">{u.phone}</p>}
                      </td>
                      <td className="px-4 py-3">
                        {isStaffTab ? (
                          <span className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${ROLE_STYLES[u.role]}`}>
                            {ROLE_LABELS[u.role]}
                          </span>
                        ) : (
                          <span className="text-sm font-semibold text-slate-700">{u._count?.applications || 0}</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {u.bannedAt ? (
                          <div>
                            <span className="rounded-lg bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700">Suspended</span>
                            {u.banReason && <p className="mt-1.5 max-w-[180px] text-xs text-slate-500">{u.banReason}</p>}
                          </div>
                        ) : (
                          <span className="rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">Active</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {device ? (
                          <button type="button" onClick={() => setDevices(u)} className="text-left hover:text-primary-700">
                            <p className="font-medium text-slate-800">
                              {device.browser} · {device.os}
                            </p>
                            <p className="text-xs text-slate-500">
                              {device.deviceType} · {device.ipAddress || "Unknown IP"} · {timeAgo(device.lastSeenAt)}
                            </p>
                            {u.sessions.length > 1 && (
                              <p className="text-xs font-semibold text-primary-700">+{u.sessions.length - 1} more</p>
                            )}
                          </button>
                        ) : (
                          <p className="text-xs text-slate-400">
                            Not signed in
                            {u.lastSeenAt && <><br />Last seen {timeAgo(u.lastSeenAt)}</>}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500">{formatDateTime(u.createdAt)}</td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-1.5">
                          <button type="button" title="Devices" aria-label="Devices" onClick={() => setDevices(u)} className={iconButton}>
                            <MonitorSmartphone size={16} />
                          </button>
                          <button type="button" title="Edit" aria-label="Edit" onClick={() => setEditing(u)} className={iconButton}>
                            <Pencil size={16} />
                          </button>
                          {u.bannedAt ? (
                            <button type="button" title="Unban" aria-label="Unban" disabled={busy}
                              onClick={() => void run(() => post(`/admin/users/${u.id}/unban`, {}), `${u.name} can sign in again`)}
                              className={`${iconButton} text-emerald-700`}>
                              <UserCheck size={16} />
                            </button>
                          ) : (
                            <button type="button" title={self ? "You cannot suspend yourself" : "Ban"} aria-label="Ban"
                              disabled={self || busy} onClick={() => { setBanReason(""); setBanning(u); }}
                              className={`${iconButton} hover:!border-rose-200 hover:!text-rose-600`}>
                              <Ban size={16} />
                            </button>
                          )}
                          {u.role !== "CANDIDATE" && (
                            <button type="button" title={self ? "You cannot delete yourself" : "Delete"} aria-label="Delete"
                              disabled={self || busy} onClick={() => setDeleting(u)}
                              className={`${iconButton} hover:!border-rose-200 hover:!text-rose-600`}>
                              <Trash2 size={16} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <Pagination
          page={page}
          pageSize={pageSize}
          total={current?.total ?? 0}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
          loading={loading}
          label="users"
        />
      </section>

      {editing && (
        <StaffFormModal
          user={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); void refresh(); }}
        />
      )}

      {devices && (
        <Modal title={`${devices.name}'s devices`} onClose={() => setDevices(null)}>
          <p className="mb-4 flex items-start gap-2 rounded-xl bg-primary-50 p-3 text-xs text-primary-800">
            <ShieldCheck size={15} className="mt-px shrink-0" />
            {devices.role === "CANDIDATE"
              ? "Candidates can be signed in on one device at a time. A new sign-in ends the previous one."
              : "Staff accounts have no device limit and can be signed in on several devices at once."}
          </p>
          {devices.sessions.length ? (
            <div className="space-y-2">
              {devices.sessions.map((s) => <DeviceSummary key={s.id} session={s} />)}
            </div>
          ) : (
            <p className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">
              Not signed in on any device.
              {devices.lastSeenAt && <> Last active {timeAgo(devices.lastSeenAt)}.</>}
            </p>
          )}
          {devices.sessions.length > 0 && (
            <button type="button" disabled={busy}
              onClick={() => void run(() => post(`/admin/users/${devices.id}/sessions/revoke`, {}), "Signed out of all devices")}
              className="mt-5 inline-flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50">
              <LogOut size={16} />
              {devices.id === me?.id ? "Sign out my other devices" : "Sign out of all devices"}
            </button>
          )}
        </Modal>
      )}

      {banning && (
        <Modal title={`Suspend ${banning.name}?`} onClose={() => setBanning(null)}>
          <p className="text-sm text-slate-600">
            They will be signed out immediately and won&apos;t be able to sign in until you unban them.
            Their applications and data are kept.
          </p>
          <label className="mt-4 block text-sm font-semibold text-slate-700">
            Reason (optional, visible to admins only)
            <textarea rows={3} maxLength={500} value={banReason} onChange={(e) => setBanReason(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-primary-400 focus:ring-4 focus:ring-primary-50" />
          </label>
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" onClick={() => setBanning(null)}
              className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">
              Cancel
            </button>
            <button type="button" disabled={busy}
              onClick={async () => {
                const ok = await run(
                  () => post(`/admin/users/${banning.id}/ban`, { reason: banReason.trim() || undefined }),
                  `${banning.name} has been suspended`,
                );
                if (ok) setBanning(null);
              }}
              className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50">
              <Ban size={16} /> Suspend
            </button>
          </div>
        </Modal>
      )}

      {deleting && (
        <Modal title={`Delete ${deleting.name}?`} onClose={() => setDeleting(null)}>
          <p className="text-sm text-slate-600">
            This permanently deletes the {ROLE_LABELS[deleting.role]} account <strong>{deleting.email}</strong>.
            This cannot be undone.
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" onClick={() => setDeleting(null)}
              className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">
              Cancel
            </button>
            <button type="button" disabled={busy}
              onClick={async () => {
                const ok = await run(() => request(`/admin/users/${deleting.id}`, { method: "DELETE" }), "Account deleted");
                if (ok) setDeleting(null);
              }}
              className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50">
              <Trash2 size={16} /> Delete
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
