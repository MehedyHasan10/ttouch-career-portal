"use client";

import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { Loader2, RotateCcw, Save } from "lucide-react";
import { request } from "@/lib/api";
import { useSession } from "@/lib/session";
import ExamSecurityForm, { validatePolicy, type ExamPolicy } from "@/components/admin/ExamSecurityForm";

type Response = { policy: ExamPolicy; defaults: ExamPolicy; updatedAt: string | null };

export default function ExamSecurityPage() {
  const { user, loading } = useSession();
  const [data, setData] = useState<Response | null>(null);
  const [policy, setPolicy] = useState<ExamPolicy | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const isAdmin = user?.role === "ADMIN";

  useEffect(() => {
    if (!isAdmin) return;
    request<Response>("/admin/settings/exam-security")
      .then((r) => {
        setData(r);
        setPolicy(r.policy);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Unable to load settings"));
  }, [isAdmin]);

  async function save() {
    if (!policy) return;
    const problem = validatePolicy(policy);
    if (problem) return toast.error(problem);
    setSaving(true);
    try {
      const r = await request<Response>("/admin/settings/exam-security", { method: "PUT", body: JSON.stringify(policy) });
      setData(r);
      setPolicy(r.policy);
      toast.success("Exam security settings saved");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Unable to save");
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <div className="rounded-xl bg-white p-8 text-slate-600">Loading…</div>;
  if (!isAdmin) return <div className="rounded-xl bg-white p-8 text-slate-600">Administrator access is required to change exam security.</div>;

  const dirty = Boolean(data && policy && JSON.stringify(data.policy) !== JSON.stringify(policy));

  return (
    <div className="space-y-6">
      <section>
        <p className="mb-2 text-xs font-bold uppercase tracking-[0.2em] text-primary-700">Settings</p>
        <h1 className="text-2xl font-bold text-slate-900">Exam Security</h1>
        <p className="mt-1 max-w-3xl text-sm text-slate-500">
          Default protections for online exams. Each exam can use these or its own settings (Online Exams → shield icon).
          Browser-based protection deters and detects cheating; it can&apos;t block OS-level screenshots, screen recording or a second device.
        </p>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        {error ? (
          <p className="rounded-xl bg-rose-50 p-4 text-sm text-rose-700">{error}</p>
        ) : !policy || !data ? (
          <p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 size={16} className="animate-spin" /> Loading settings…</p>
        ) : (
          <>
            <ExamSecurityForm value={policy} onChange={setPolicy} disabled={saving} />
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-5">
              <button
                type="button"
                onClick={() => setPolicy(data.defaults)}
                disabled={saving}
                className="inline-flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-100"
              >
                <RotateCcw size={16} /> Restore recommended defaults
              </button>
              <div className="flex items-center gap-3">
                {data.updatedAt && <span className="text-xs text-slate-500">Last saved {new Date(data.updatedAt).toLocaleString()}</span>}
                <button
                  type="button"
                  onClick={() => void save()}
                  disabled={saving || !dirty}
                  className="inline-flex items-center gap-2 rounded-xl bg-primary-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-primary-700 disabled:opacity-50"
                >
                  {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} Save settings
                </button>
              </div>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
