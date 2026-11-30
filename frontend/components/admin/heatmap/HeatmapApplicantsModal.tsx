"use client";

import { useState } from "react";
import { Search } from "lucide-react";
import { mediaUrl } from "@/lib/api";
import { Status } from "@/components/admin/ui";
import Modal from "@/components/admin/Modal";
import Pagination from "@/components/admin/Pagination";
import { useDebouncedValue, usePagedList } from "@/components/admin/usePagedList";

type Applicant = {
  id: string;
  createdAt: string;
  status: string;
  geoDivision: string | null;
  geoDistrict: string | null;
  geoUpazila: string | null;
  geoCity: string | null;
  geoMethod: string | null;
  user: { id: string; name: string; email: string; phone: string | null; imageUrl: string | null };
  job: { title: string; department: { name: string } | null };
};

const METHOD: Record<string, string> = {
  APPLICATION_IP: "From the IP used to apply",
  LOGIN_IP: "Estimated from a sign-in IP",
};

/** Applicants from one district (or with unknown location), with the page filters. */
export default function HeatmapApplicantsModal({
  district,
  filters,
  onClose,
}: {
  district: string;
  filters: Record<string, string | undefined>;
  onClose: () => void;
}) {
  const [search, setSearch] = useState("");
  const debounced = useDebouncedValue(search, 300);
  const list = usePagedList<Applicant>("/admin/heatmap/applicants", { ...filters, district, search: debounced });
  const title = district === "UNKNOWN" ? "Applicants with unknown location" : `Applicants from ${district}`;

  return (
    <Modal size="xl" title={title} subtitle={`${list.total.toLocaleString()} application${list.total === 1 ? "" : "s"} with the current filters`} onClose={onClose}>
      <div className="border-b border-slate-100 p-4 sm:px-6">
        <label className="relative block max-w-md">
          <span className="sr-only">Search applicants</span>
          <Search size={16} className="pointer-events-none absolute left-3 top-3 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Name, email or position"
            className="h-10 w-full rounded-xl border border-slate-200 pl-9 pr-3 text-sm outline-none focus:border-primary-400 focus:ring-2 focus:ring-primary-100"
          />
        </label>
      </div>
      {list.error && <p className="m-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{list.error}</p>}
      <div className="overflow-x-auto">
        <table className={`w-full min-w-[820px] text-left text-sm ${list.loading ? "opacity-60" : ""}`}>
          <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-5 py-3">Candidate</th>
              <th className="px-3 py-3">Position</th>
              <th className="px-3 py-3">Applied</th>
              <th className="px-3 py-3">Status</th>
              <th className="px-5 py-3">Location (approx.)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {list.items.map((a) => (
              <tr key={a.id} className="align-top">
                <td className="px-5 py-3">
                  <div className="flex items-center gap-3">
                    {a.user.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={mediaUrl(a.user.imageUrl)} alt="" className="h-9 w-9 shrink-0 rounded-full object-cover" />
                    ) : (
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary-100 text-sm font-bold text-primary-700">
                        {a.user.name.charAt(0).toUpperCase()}
                      </span>
                    )}
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-slate-900">{a.user.name}</p>
                      <p className="truncate text-xs text-slate-500">{a.user.email}</p>
                    </div>
                  </div>
                </td>
                <td className="px-3 py-3">
                  <p className="text-slate-800">{a.job.title}</p>
                  <p className="text-xs text-slate-400">{a.job.department?.name ?? ""}</p>
                </td>
                <td className="whitespace-nowrap px-3 py-3 text-xs text-slate-600">
                  {new Date(a.createdAt).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}
                </td>
                <td className="px-3 py-3"><Status value={a.status} /></td>
                <td className="px-5 py-3 text-xs">
                  {a.geoDistrict ? (
                    <>
                      <p className="font-semibold text-slate-800">
                        {[a.geoUpazila, a.geoDistrict].filter(Boolean).join(", ")}
                      </p>
                      <p className="text-slate-500">{a.geoDivision} division{a.geoCity ? ` · ${a.geoCity}` : ""}</p>
                      <p className="text-slate-400">{METHOD[a.geoMethod ?? ""] ?? ""}</p>
                    </>
                  ) : (
                    <span className="text-slate-400">Unknown (no Bangladeshi IP on record)</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!list.loading && !list.items.length && <p className="px-6 py-10 text-center text-sm text-slate-500">No applicants match.</p>}
      </div>
      <Pagination page={list.page} pageSize={list.pageSize} total={list.total} onPageChange={list.setPage} onPageSizeChange={list.setPageSize} loading={list.loading} label="applicants" />
    </Modal>
  );
}
