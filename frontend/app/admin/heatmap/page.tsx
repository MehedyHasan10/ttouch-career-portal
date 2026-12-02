"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import { Download, FilterX, Info, Loader2, MapPin, RefreshCw, Trophy, Users } from "lucide-react";
import { API, post, request } from "@/lib/api";
import { useSession } from "@/lib/session";
import { dayEndIso, dayStartIso, toQuery } from "@/components/admin/usePagedList";
import BangladeshMap, { type GeoCollection } from "@/components/admin/heatmap/BangladeshMap";
import HeatmapApplicantsModal from "@/components/admin/heatmap/HeatmapApplicantsModal";
import { useDialog } from "@/lib/dialog";

type Stats = {
  total: number;
  located: number;
  unknown: number;
  methods: Record<string, number>;
  divisions: { name: string; bn: string; count: number }[];
  districts: { name: string; bn: string; division: string; count: number }[];
  upazilas: { name: string; district: string; division: string; count: number }[];
  sources: { boundaries: string; geoip: { source: string; attribution: string; generatedAt: string } | null };
};
type Areas = {
  divisions: { name: string }[];
  districts: { name: string; division: string }[];
  upazilas: { name: string; district: string }[];
};

const STATUSES: Record<string, string> = {
  APPLIED: "Applied",
  SHORTLISTED: "Shortlisted",
  EXAM_INVITED: "Exam invited",
  EXAM_COMPLETED: "Exam completed",
  EXAM_PASSED: "Exam passed",
  EXAM_FAILED: "Exam failed",
  INTERVIEW: "Interview",
  REJECTED: "Rejected",
  HIRED: "Hired",
};

const emptyFilters = { division: "", district: "", upazila: "", departmentId: "", jobId: "", status: "", from: "", to: "" };

const field =
  "h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800 outline-none focus:border-primary-400 focus:ring-2 focus:ring-primary-100";
const caption = "mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-500";
const card = "rounded-2xl border border-slate-200 bg-white shadow-sm";

export default function HeatmapPage() {
  const dialog = useDialog();
  const { user, loading: sessionLoading } = useSession();
  const allowed = Boolean(user && ["ADMIN", "HR", "REVIEWER"].includes(user.role));

  const [filters, setFilters] = useState(emptyFilters);
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [areas, setAreas] = useState<Areas | null>(null);
  const [geo, setGeo] = useState<{ districts: GeoCollection; divisions: GeoCollection } | null>(null);
  const [departments, setDepartments] = useState<{ id: string; name: string }[]>([]);
  const [jobs, setJobs] = useState<{ id: string; title: string; departmentId?: string }[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [exporting, setExporting] = useState<string | null>(null);
  const [relocating, setRelocating] = useState(false);

  // Query sent to the API: dates become local-day boundaries.
  const query = useMemo(
    () => ({ ...filters, from: dayStartIso(filters.from), to: dayEndIso(filters.to) }),
    [filters],
  );

  useEffect(() => {
    if (!allowed) return;
    void Promise.all([
      fetch("/geo/bd-districts.json").then((r) => r.json()),
      fetch("/geo/bd-divisions.json").then((r) => r.json()),
    ])
      .then(([districts, divisions]) => setGeo({ districts, divisions }))
      .catch(() => setError("The Bangladesh map could not be loaded"));
    void request<Areas>("/admin/heatmap/areas").then(setAreas).catch(() => setAreas(null));
    void request<{ id: string; name: string }[]>("/departments").then(setDepartments).catch(() => setDepartments([]));
    void request<{ id: string; title: string; departmentId?: string }[]>("/jobs?all=true").then(setJobs).catch(() => setJobs([]));
  }, [allowed]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setStats(await request<Stats>(`/admin/heatmap?${toQuery(query)}`));
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load the heatmap");
    } finally {
      setLoading(false);
    }
  }, [query]);

  useEffect(() => {
    if (allowed) void load();
  }, [allowed, load]);

  const setFilter = (key: keyof typeof emptyFilters, value: string) =>
    setFilters((prev) => ({
      ...prev,
      [key]: value,
      // Narrower choices that no longer fit are cleared.
      ...(key === "division" ? { district: "", upazila: "" } : {}),
      ...(key === "district" ? { upazila: "" } : {}),
      ...(key === "departmentId" ? { jobId: "" } : {}),
    }));

  const counts = useMemo(() => Object.fromEntries((stats?.districts ?? []).map((d) => [d.name, d.count])), [stats]);
  const ranked = (stats?.districts ?? []).filter((d) => d.count > 0);
  const top = ranked[0];
  const maxDistrict = top?.count ?? 0;
  const maxDivision = Math.max(1, ...(stats?.divisions ?? []).map((d) => d.count));
  const hasFilters = JSON.stringify(filters) !== JSON.stringify(emptyFilters);

  const districtOptions = (areas?.districts ?? []).filter((d) => !filters.division || d.division === filters.division);
  const upazilaOptions = (areas?.upazilas ?? []).filter((u) => u.district === filters.district);
  const jobOptions = jobs.filter((j) => !filters.departmentId || j.departmentId === filters.departmentId);

  async function exportFile(format: "xlsx" | "csv", scope: "districts" | "applicants") {
    const key = `${format}-${scope}`;
    setExporting(key);
    try {
      const response = await fetch(`${API}/api/admin/heatmap/export?${toQuery({ ...query, format, scope })}`, { credentials: "include" });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.message || `Export failed (${response.status})`);
      }
      const blob = await response.blob();
      const name = response.headers.get("content-disposition")?.match(/filename="([^"]+)"/)?.[1] ?? `application-heatmap.${format}`;
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = name;
      link.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Export failed");
    } finally {
      setExporting(null);
    }
  }

  async function relocate() {
    const ok = await dialog.confirm({
      title: "Recalculate all locations?",
      message: "Every application's location is worked out again from its IP address. Use this after updating the IP data.",
      confirmLabel: "Recalculate",
    });
    if (!ok) return;
    setRelocating(true);
    try {
      const result = await post<{ processed: number; located: number }>("/admin/heatmap/relocate", {});
      toast.success(`${result.located} of ${result.processed} applications located`);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Unable to recalculate");
    } finally {
      setRelocating(false);
    }
  }

  if (sessionLoading) return <div className="rounded-xl bg-white p-8 text-slate-600">Loading…</div>;
  if (!allowed) return <div className="rounded-xl bg-white p-8 text-slate-600">Recruitment staff access is required to view the application heatmap.</div>;

  const share = (n: number) => (stats?.located ? `${((n / stats.located) * 100).toFixed(1)}%` : "—");

  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="mb-2 text-xs font-bold uppercase tracking-[0.2em] text-primary-700">Account</p>
          <h1 className="text-2xl font-bold text-slate-900">Application Heatmap</h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-500">Where job applications come from across Bangladesh&apos;s 8 divisions and 64 districts.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {user?.role === "ADMIN" && (
            <button
              type="button"
              onClick={() => void relocate()}
              disabled={relocating}
              title="Recalculate all locations (after updating the IP data)"
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw size={16} className={relocating ? "animate-spin" : ""} /> Refresh locations
            </button>
          )}
          {(
            [
              ["xlsx", "districts", "Excel"],
              ["csv", "districts", "CSV (districts)"],
              ["csv", "applicants", "CSV (applicants)"],
            ] as const
          ).map(([format, scope, label]) => (
            <button
              key={`${format}-${scope}`}
              type="button"
              disabled={exporting !== null}
              onClick={() => void exportFile(format, scope)}
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-semibold text-slate-700 hover:border-primary-200 hover:text-primary-700 disabled:opacity-50"
            >
              {exporting === `${format}-${scope}` ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />} {label}
            </button>
          ))}
        </div>
      </section>

      <section className={`${card} grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-8`}>
        <label>
          <span className={caption}>Division</span>
          <select className={field} value={filters.division} onChange={(e) => setFilter("division", e.target.value)}>
            <option value="">All divisions</option>
            {(areas?.divisions ?? []).map((d) => (
              <option key={d.name} value={d.name}>{d.name}</option>
            ))}
          </select>
        </label>
        <label>
          <span className={caption}>District</span>
          <select className={field} value={filters.district} onChange={(e) => setFilter("district", e.target.value)}>
            <option value="">All districts</option>
            {districtOptions.map((d) => (
              <option key={d.name} value={d.name}>{d.name}</option>
            ))}
          </select>
        </label>
        <label>
          <span className={caption}>Upazila</span>
          <select className={field} value={filters.upazila} disabled={!filters.district} title={filters.district ? undefined : "Choose a district first"} onChange={(e) => setFilter("upazila", e.target.value)}>
            <option value="">All upazilas</option>
            {upazilaOptions.map((u) => (
              <option key={u.name} value={u.name}>{u.name}</option>
            ))}
          </select>
        </label>
        <label>
          <span className={caption}>Department</span>
          <select className={field} value={filters.departmentId} onChange={(e) => setFilter("departmentId", e.target.value)}>
            <option value="">All departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>{d.name}</option>
            ))}
          </select>
        </label>
        <label>
          <span className={caption}>Position</span>
          <select className={field} value={filters.jobId} onChange={(e) => setFilter("jobId", e.target.value)}>
            <option value="">All positions</option>
            {jobOptions.map((j) => (
              <option key={j.id} value={j.id}>{j.title}</option>
            ))}
          </select>
        </label>
        <label>
          <span className={caption}>Status</span>
          <select className={field} value={filters.status} onChange={(e) => setFilter("status", e.target.value)}>
            <option value="">All statuses</option>
            {Object.entries(STATUSES).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </label>
        <label>
          <span className={caption}>From</span>
          <input type="date" className={field} value={filters.from} max={filters.to || undefined} onChange={(e) => setFilter("from", e.target.value)} />
        </label>
        <label>
          <span className={caption}>To</span>
          <input type="date" className={field} value={filters.to} min={filters.from || undefined} onChange={(e) => setFilter("to", e.target.value)} />
        </label>
        {hasFilters && (
          <div className="sm:col-span-2 lg:col-span-4 xl:col-span-8">
            <button type="button" onClick={() => setFilters(emptyFilters)} className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary-700 hover:underline">
              <FilterX size={15} /> Clear filters
            </button>
          </div>
        )}
      </section>

      {error && <p className="rounded-xl bg-rose-50 p-4 text-sm text-rose-700">{error}</p>}

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {[
          { label: "Applications", value: stats?.total.toLocaleString() ?? "—", note: hasFilters ? "With these filters" : "All time", icon: Users },
          { label: "With a location", value: stats ? stats.located.toLocaleString() : "—", note: stats?.total ? `${Math.round((stats.located / stats.total) * 100)}% of applications` : "", icon: MapPin },
          { label: "Districts reached", value: stats ? `${ranked.length} / 64` : "—", note: stats ? `${stats.divisions.filter((d) => d.count).length} of 8 divisions` : "", icon: MapPin },
          { label: "Top district", value: top ? top.name : "—", note: top ? `${top.count.toLocaleString()} applications · ${share(top.count)}` : "No located applications", icon: Trophy },
          { label: "Unknown location", value: stats?.unknown.toLocaleString() ?? "—", note: "No Bangladeshi IP on record", icon: Info, action: stats?.unknown ? () => setSelected("UNKNOWN") : undefined },
        ].map(({ label, value, note, icon: Icon, action }) => (
          <div key={label} className={`${card} p-4 ${loading ? "opacity-60" : ""}`}>
            <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-500"><Icon size={14} /> {label}</p>
            <p className="mt-1 truncate text-2xl font-bold text-slate-900">{value}</p>
            {action ? (
              <button type="button" onClick={action} className="text-xs font-semibold text-primary-700 hover:underline">{note} — view</button>
            ) : (
              <p className="text-xs text-slate-500">{note}</p>
            )}
          </div>
        ))}
      </section>

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <section className={`${card} p-4 sm:p-5`}>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-slate-900">Applications by district</h2>
            {loading && <Loader2 size={16} className="animate-spin text-slate-400" />}
          </div>
          {geo && stats ? (
            <BangladeshMap districts={geo.districts} divisions={geo.divisions} counts={counts} located={stats.located} selected={selected} onSelect={setSelected} />
          ) : (
            <div className="flex aspect-[5/6] items-center justify-center rounded-xl bg-slate-50 text-sm text-slate-400">
              <Loader2 size={18} className="mr-2 animate-spin" /> Loading map…
            </div>
          )}
          <p className="mt-3 flex items-start gap-1.5 rounded-xl bg-amber-50 p-3 text-xs leading-5 text-amber-800">
            <Info size={14} className="mt-0.5 shrink-0" />
            Locations are estimated from applicants&apos; IP addresses, so they are approximate. Mobile networks often route through Dhaka, which
            makes Dhaka look larger than it is. Upazilas are the least precise.
          </p>
          {stats?.sources && (
            <p className="mt-2 text-[11px] leading-4 text-slate-400">
              {stats.sources.boundaries} {stats.sources.geoip ? `${stats.sources.geoip.attribution} Data: ${stats.sources.geoip.source}.` : "IP data not installed."}
            </p>
          )}
        </section>

        <section className={`${card} flex flex-col`}>
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-5 py-4">
            <h2 className="text-base font-bold text-slate-900">District ranking</h2>
            <span className="text-xs text-slate-500">{ranked.length} with applications</span>
          </div>
          {ranked.length ? (
            <ol className="divide-y divide-slate-100">
              {(showAll ? stats!.districts : ranked.slice(0, 15)).map((d, i) => (
                <li key={d.name}>
                  <button
                    type="button"
                    onClick={() => d.count && setSelected(d.name)}
                    disabled={!d.count}
                    className={`flex w-full items-center gap-3 px-5 py-2.5 text-left ${d.count ? "hover:bg-slate-50" : "cursor-default"} ${selected === d.name ? "bg-primary-50/60" : ""}`}
                  >
                    <span className="w-6 shrink-0 text-right text-xs font-bold tabular-nums text-slate-400">{d.count ? i + 1 : "–"}</span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-2">
                        <span className="truncate text-sm font-semibold text-slate-900">
                          {d.name} <span className="font-normal text-slate-400">· {d.division}</span>
                        </span>
                        <span className="shrink-0 text-sm font-bold tabular-nums text-slate-900">
                          {d.count.toLocaleString()} <span className="text-xs font-normal text-slate-500">{d.count ? share(d.count) : ""}</span>
                        </span>
                      </span>
                      <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-slate-100">
                        <span className="block h-full rounded-full bg-[var(--map-5)]" style={{ width: `${maxDistrict ? (d.count / maxDistrict) * 100 : 0}%` }} />
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          ) : (
            <p className="px-5 py-10 text-center text-sm text-slate-500">{loading ? "Loading…" : "No located applications match these filters."}</p>
          )}
          {stats && (
            <button type="button" onClick={() => setShowAll((v) => !v)} className="border-t border-slate-100 px-5 py-3 text-left text-xs font-semibold text-primary-700 hover:bg-slate-50">
              {showAll ? "Show districts with applications only" : "Show all 64 districts"}
            </button>
          )}
        </section>
      </div>

      <div className="grid items-start gap-6 xl:grid-cols-2">
        <section className={card}>
          <h2 className="border-b border-slate-100 px-5 py-4 text-base font-bold text-slate-900">Divisions</h2>
          <ul className="divide-y divide-slate-100">
            {(stats?.divisions ?? []).map((d) => (
              <li key={d.name}>
                <button type="button" onClick={() => setFilter("division", filters.division === d.name ? "" : d.name)} className="flex w-full items-center gap-3 px-5 py-2.5 text-left hover:bg-slate-50" title="Filter by this division">
                  <span className="w-28 shrink-0 text-sm font-semibold text-slate-900">
                    {d.name} <span className="block text-xs font-normal text-slate-400">{d.bn}</span>
                  </span>
                  <span className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                    <span className="block h-full rounded-full bg-[var(--map-5)]" style={{ width: `${(d.count / maxDivision) * 100}%` }} />
                  </span>
                  <span className="w-24 shrink-0 text-right text-sm font-bold tabular-nums text-slate-900">
                    {d.count.toLocaleString()} <span className="text-xs font-normal text-slate-500">{d.count ? share(d.count) : ""}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>

        <section className={card}>
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-5 py-4">
            <h2 className="text-base font-bold text-slate-900">Upazilas</h2>
            <span className="text-xs text-slate-500">{stats?.upazilas.length ?? 0} with applications</span>
          </div>
          {stats?.upazilas.length ? (
            <div className="max-h-[420px] overflow-y-auto">
              <table className="w-full text-left text-sm">
                <thead className="sticky top-0 bg-slate-50 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-5 py-2.5">Upazila</th>
                    <th className="px-3 py-2.5">District</th>
                    <th className="px-5 py-2.5 text-right">Applications</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {stats.upazilas.map((u) => (
                    <tr key={`${u.district}-${u.name}`}>
                      <td className="px-5 py-2.5 font-medium text-slate-900">{u.name}</td>
                      <td className="px-3 py-2.5 text-slate-600">{u.district} <span className="text-xs text-slate-400">· {u.division}</span></td>
                      <td className="px-5 py-2.5 text-right font-bold tabular-nums text-slate-900">{u.count.toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="px-5 py-10 text-center text-sm text-slate-500">No upazila-level locations for these filters.</p>
          )}
        </section>
      </div>

      {selected && (
        <HeatmapApplicantsModal
          district={selected}
          filters={{ ...query, district: undefined }}
          onClose={() => setSelected(null)}
        />
      )}
    </div>
  );
}
