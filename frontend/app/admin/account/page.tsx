"use client";

import { useCallback, useEffect, useState } from "react";
import { UserRound } from "lucide-react";
import { request, mediaUrl } from "@/lib/api";
import { useSession } from "@/lib/session";
import { Panel } from "@/components/admin/ui";
import ChangePasswordForm from "@/components/ChangePasswordForm";
import { ThemeCards } from "@/components/theme/ThemePicker";
import DeviceSummary, { type DeviceSession } from "@/components/admin/DeviceSummary";

const ROLE_LABELS: Record<string, string> = {
  ADMIN: "Administrator",
  HR: "HR",
  REVIEWER: "Reviewer",
};

export default function AdminAccount() {
  const { user, loading } = useSession();
  const [sessions, setSessions] = useState<DeviceSession[] | null>(null);

  const loadSessions = useCallback(() => {
    request<DeviceSession[]>("/auth/sessions")
      .then(setSessions)
      .catch(() => setSessions([]));
  }, []);

  useEffect(() => {
    if (user) loadSessions();
  }, [user, loadSessions]);

  if (loading) return <div className="rounded-xl bg-white p-8 text-slate-600">Loading account…</div>;
  if (!user) return <div className="rounded-xl bg-white p-8 text-slate-600">Please sign in.</div>;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Panel title="My account" subtitle="Your staff account details.">
        <div className="flex items-center gap-4">
          <div className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-full bg-primary-100 text-xl font-bold text-primary-700">
            {user.imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={mediaUrl(user.imageUrl)} alt="" className="h-full w-full object-cover" />
            ) : (
              user.name?.trim().charAt(0).toUpperCase() || <UserRound size={24} />
            )}
          </div>
          <dl className="grid min-w-0 gap-1 text-sm">
            <dt className="sr-only">Name</dt>
            <dd className="truncate text-base font-bold text-slate-900">{user.name}</dd>
            <dt className="sr-only">Email</dt>
            <dd className="break-all text-slate-600">{user.email}</dd>
            <dt className="sr-only">Role</dt>
            <dd>
              <span className="rounded-lg bg-primary-50 px-2.5 py-1 text-xs font-semibold text-primary-700">
                {ROLE_LABELS[user.role] || user.role}
              </span>
            </dd>
          </dl>
        </div>
      </Panel>

      <Panel title="Appearance" subtitle="Saved to your account, so it follows you to every device. Changes apply instantly.">
        <ThemeCards />
      </Panel>

      <ChangePasswordForm onChanged={loadSessions} />

      <Panel title="Signed-in devices" subtitle="Devices currently signed in to your account.">
        {sessions === null ? (
          <p className="text-sm text-slate-500">Loading devices…</p>
        ) : sessions.length ? (
          <div className="space-y-2">
            {sessions.map((s) => (
              <DeviceSummary key={s.id} session={s} />
            ))}
          </div>
        ) : (
          <p className="text-sm text-slate-500">No active devices.</p>
        )}
      </Panel>
    </div>
  );
}
