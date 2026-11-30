"use client";

import { useState } from "react";
import { FileText, Inbox, ServerCog } from "lucide-react";
import { useSession } from "@/lib/session";
import SmtpSettingsForm from "@/components/admin/settings/SmtpSettingsForm";
import EmailTemplatesPanel from "@/components/admin/settings/EmailTemplatesPanel";
import EmailActivityPanel from "@/components/admin/settings/EmailActivityPanel";

const TABS = [
  { id: "smtp", label: "SMTP & sender", icon: ServerCog },
  { id: "templates", label: "Email templates", icon: FileText },
  { id: "activity", label: "Email activity", icon: Inbox },
] as const;

type Tab = (typeof TABS)[number]["id"];

export default function EmailSettingsPage() {
  const { user, loading } = useSession();
  const [tab, setTab] = useState<Tab>("smtp");

  if (loading) return <div className="rounded-xl bg-white p-8 text-slate-600">Loading…</div>;
  if (user?.role !== "ADMIN")
    return <div className="rounded-xl bg-white p-8 text-slate-600">Administrator access is required to manage email settings.</div>;

  return (
    <div className="space-y-6">
      <section>
        <p className="mb-2 text-xs font-bold uppercase tracking-[0.2em] text-primary-700">Settings</p>
        <h1 className="text-2xl font-bold text-slate-900">Email Settings</h1>
        <p className="mt-1 text-sm text-slate-500">
          Configure the mail server, edit the emails candidates receive and follow every email that was sent.
        </p>
      </section>

      <div role="tablist" aria-label="Email settings sections" className="flex gap-1 overflow-x-auto overflow-y-hidden border-b border-slate-200 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`-mb-px inline-flex shrink-0 items-center gap-2 border-b-2 px-4 py-3 text-sm font-semibold transition-colors ${
              tab === id ? "border-primary-600 text-primary-700" : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <Icon size={17} /> {label}
          </button>
        ))}
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        {tab === "smtp" && <SmtpSettingsForm defaultTestEmail={user.email} />}
        {tab === "templates" && <EmailTemplatesPanel />}
        {tab === "activity" && <EmailActivityPanel />}
      </section>
    </div>
  );
}
