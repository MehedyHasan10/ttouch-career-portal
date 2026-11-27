"use client";
import { useState } from "react";
import Link from "next/link";
import toast from "react-hot-toast";
import { API, post, patch } from "@/lib/api";
import { useAdminData } from "@/components/admin/useAdminData";
import { useAction } from "@/components/admin/useAction";
import AdminGate from "@/components/admin/AdminGate";
import ApplicationsTable from "@/components/admin/ApplicationsTable";
import {
  Panel,
  Empty,
  Status,
  input,
  button,
  secondary,
  label,
  applicationStatuses,
  jobStatuses,
} from "@/components/admin/ui";

export default function Page() {
  const { data, user, loading, refresh } = useAdminData(["applications"]);
  const action = useAction(refresh);
  const [form, setForm] = useState({
    applicationId: "",
    scheduledAt: "",
    meetingUrl: "",
  });
  return (
    <AdminGate loading={loading} user={user}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="mb-2 text-xs font-bold uppercase tracking-widest text-violet-700">
              Recruitment Management
            </p>
            <h1 className="text-3xl font-bold text-slate-900">Interviews</h1>
          </div>
          <button
            type="button"
            className={secondary}
            onClick={() => void refresh()}
          >
            ↻ Refresh
          </button>
        </div>
        <Panel
          title="Schedule Interview"
          subtitle="Arrange an interview and notify the candidate"
        >
          <form
            className="grid gap-4 md:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault();
              void action(
                () =>
                  post("/admin/interviews", {
                    ...form,
                    scheduledAt: new Date(form.scheduledAt).toISOString(),
                  }),
                "Interview scheduled",
              );
            }}
          >
            <label className={label + " md:col-span-2"}>
              Candidate
              <select
                required
                className={input}
                value={form.applicationId}
                onChange={(e) =>
                  setForm({ ...form, applicationId: e.target.value })
                }
              >
                <option value="">Select candidate</option>
                {(data.applications || []).map((app) => (
                  <option key={app.id} value={app.id}>
                    {app.user?.name} — {app.job?.title}
                  </option>
                ))}
              </select>
            </label>
            <label className={label}>
              Interview date and time
              <input
                required
                type="datetime-local"
                className={input}
                value={form.scheduledAt}
                onChange={(e) =>
                  setForm({ ...form, scheduledAt: e.target.value })
                }
              />
            </label>
            <label className={label}>
              Meeting URL (optional)
              <input
                type="url"
                className={input}
                value={form.meetingUrl}
                onChange={(e) =>
                  setForm({ ...form, meetingUrl: e.target.value })
                }
              />
            </label>
            <div className="md:col-span-2">
              <button className={button}>Schedule & Notify</button>
            </div>
          </form>
        </Panel>
      </div>
    </AdminGate>
  );
}
