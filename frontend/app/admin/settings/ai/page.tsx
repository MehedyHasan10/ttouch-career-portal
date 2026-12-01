"use client";

import { useEffect, useState, type ReactNode } from "react";
import toast from "react-hot-toast";
import { AlertTriangle, CheckCircle2, KeyRound, Loader2, PlugZap, RefreshCw, RotateCcw, Save, Sparkles, XCircle } from "lucide-react";
import { request, post } from "@/lib/api";
import { useSession } from "@/lib/session";
import Pagination from "@/components/admin/Pagination";
import { usePagedList } from "@/components/admin/usePagedList";

type Usage = {
  evaluations: number;
  completed: number;
  failed: number;
  queued: number;
  apiRequests: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  averageLatencyMs: number | null;
  last24Hours: { evaluations: number; tokens: number };
  last30Days: { evaluations: number; tokens: number };
  lastEvaluatedAt: string | null;
};

type AiSettings = {
  provider: string;
  providerLabel: string;
  enabled: boolean;
  autoEvaluate: boolean;
  model: string;
  modelOverride: string | null;
  defaultModel: string;
  apiKey: { configured: boolean; masked: string | null; source: string | null };
  available: boolean;
  reason: string | null;
  lastTest: { at: string; ok: boolean | null; detail: string | null } | null;
  updatedAt: string | null;
  usage: Usage;
};

type Failure = {
  id: string;
  createdAt: string;
  trigger: string;
  attempts: number;
  model: string | null;
  error: string | null;
  examTitle: string;
  candidateName: string;
  question: string;
  canRetry: boolean;
};

type Form = { enabled: boolean; autoEvaluate: boolean; model: string };

const n = (value: number) => value.toLocaleString();
const field =
  "h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-800 outline-none focus:border-primary-400 focus:ring-4 focus:ring-primary-50";

function Toggle({ checked, onChange, label, hint, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint: ReactNode; disabled?: boolean }) {
  return (
    <label className={`flex items-start justify-between gap-4 rounded-xl border border-slate-200 p-3.5 ${disabled ? "opacity-60" : "cursor-pointer hover:border-primary-200"}`}>
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-slate-900">{label}</span>
        <span className="mt-0.5 block text-xs leading-5 text-slate-500">{hint}</span>
      </span>
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-1 h-5 w-5 shrink-0 accent-primary-600"
      />
    </label>
  );
}

function Tile({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="rounded-xl border border-slate-200 p-3.5">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-1 text-xl font-bold tabular-nums text-slate-900">{value}</p>
      {note && <p className="mt-0.5 text-xs text-slate-500">{note}</p>}
    </div>
  );
}

export default function AiSettingsPage() {
  const { user, loading } = useSession();
  const isAdmin = user?.role === "ADMIN";
  const [data, setData] = useState<AiSettings | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [retrying, setRetrying] = useState("");
  const failures = usePagedList<Failure>("/admin/settings/ai/failures", {}, { enabled: isAdmin });

  const apply = (r: AiSettings) => {
    setData(r);
    setForm({ enabled: r.enabled, autoEvaluate: r.autoEvaluate, model: r.modelOverride ?? "" });
  };
  const load = () =>
    request<AiSettings>("/admin/settings/ai")
      .then(apply)
      .catch((e) => setError(e instanceof Error ? e.message : "Unable to load settings"));

  useEffect(() => {
    if (isAdmin) void load();
  }, [isAdmin]);

  async function save() {
    if (!form) return;
    setSaving(true);
    try {
      apply(await request<AiSettings>("/admin/settings/ai", { method: "PUT", body: JSON.stringify({ ...form, model: form.model.trim() || null }) }));
      toast.success("AI settings saved");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Unable to save");
    } finally {
      setSaving(false);
    }
  }

  async function testConnection() {
    setTesting(true);
    try {
      const r = await post<{ ok: boolean; message: string }>("/admin/settings/ai/test", {});
      toast.success(r.message);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Connection failed");
    } finally {
      setTesting(false);
      void load();
    }
  }

  async function retry(id: string) {
    setRetrying(id);
    try {
      await post(`/admin/ai-evaluations/${id}/retry`, {});
      toast.success("Queued for AI evaluation");
      await Promise.all([failures.refresh(), load()]);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Unable to retry");
    } finally {
      setRetrying("");
    }
  }

  if (loading) return <div className="rounded-xl bg-white p-8 text-slate-600">Loading…</div>;
  if (!isAdmin) return <div className="rounded-xl bg-white p-8 text-slate-600">Administrator access is required to configure AI evaluation.</div>;

  const dirty = Boolean(data && form && (form.enabled !== data.enabled || form.autoEvaluate !== data.autoEvaluate || form.model.trim() !== (data.modelOverride ?? "")));
  const usage = data?.usage;

  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="mb-2 text-xs font-bold uppercase tracking-[0.2em] text-primary-700">Settings</p>
          <h1 className="text-2xl font-bold text-slate-900">AI Configuration</h1>
          <p className="mt-1 max-w-3xl text-sm text-slate-500">
            AI suggests marks for written (descriptive) exam answers only. Multiple-choice answers are never sent to the AI, candidates&apos;
            names and contact details are removed first, and a reviewer approves every mark before a result is published.
          </p>
        </div>
        <button type="button" onClick={() => void Promise.all([load(), failures.refresh()])} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">
          <RefreshCw size={16} /> Refresh
        </button>
      </section>

      {error ? (
        <p className="rounded-xl bg-rose-50 p-4 text-sm text-rose-700">{error}</p>
      ) : !data || !form || !usage ? (
        <p className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-500">
          <Loader2 size={16} className="animate-spin" /> Loading settings…
        </p>
      ) : (
        <>
          <div
            role="status"
            className={`flex items-start gap-3 rounded-2xl border p-4 text-sm ${
              data.available ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-amber-200 bg-amber-50 text-amber-800"
            }`}
          >
            {data.available ? <CheckCircle2 size={18} className="mt-px shrink-0" /> : <AlertTriangle size={18} className="mt-px shrink-0" />}
            <span>
              {data.available ? (
                <>AI evaluation is active with {data.providerLabel} ({data.model}).{" "}{data.autoEvaluate ? "Written answers are evaluated automatically after each submission." : "Automatic evaluation is off; reviewers can start it from Exam Reviews."}</>
              ) : (
                data.reason
              )}
            </span>
          </div>

          <div className="grid gap-6 xl:grid-cols-2">
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
              <h2 className="text-lg font-bold text-slate-900">Provider & connection</h2>
              <dl className="mt-4 space-y-4 text-sm">
                <div>
                  <dt className="text-xs font-bold uppercase tracking-wide text-slate-500">AI provider</dt>
                  <dd className="mt-1 font-semibold text-slate-900">{data.providerLabel}</dd>
                </div>
                <div>
                  <dt className="text-xs font-bold uppercase tracking-wide text-slate-500">API key</dt>
                  <dd className="mt-1 flex flex-wrap items-center gap-2">
                    <KeyRound size={15} className="text-slate-400" />
                    {data.apiKey.configured ? (
                      <>
                        <span className="font-mono text-slate-800">{data.apiKey.masked}</span>
                        <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700">Configured</span>
                        <span className="text-xs text-slate-500">from {data.apiKey.source} in the backend .env file</span>
                      </>
                    ) : (
                      <>
                        <span className="rounded-md bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-700">Not configured</span>
                        <span className="text-xs text-slate-500">
                          Add <code className="rounded bg-slate-100 px-1">GROQ_API_KEY=…</code> to <code className="rounded bg-slate-100 px-1">backend/.env</code> and restart the server.
                        </span>
                      </>
                    )}
                  </dd>
                  <p className="mt-1 text-xs text-slate-400">The key is kept on the server and is never shown or sent to the browser.</p>
                </div>
                <label className="block">
                  <span className="text-xs font-bold uppercase tracking-wide text-slate-500">Model</span>
                  <input
                    className={`${field} mt-1 font-mono`}
                    value={form.model}
                    onChange={(e) => setForm({ ...form, model: e.target.value })}
                    placeholder={data.defaultModel}
                    maxLength={100}
                    spellCheck={false}
                  />
                  <span className="mt-1 block text-xs text-slate-500">Leave empty to use {data.defaultModel}.</span>
                </label>
              </dl>
              <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => void testConnection()}
                  disabled={testing || dirty}
                  title={dirty ? "Save your changes first" : undefined}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:border-primary-300 hover:text-primary-700 disabled:opacity-50"
                >
                  {testing ? <Loader2 size={16} className="animate-spin" /> : <PlugZap size={16} />} Test connection
                </button>
                {data.lastTest && (
                  <span className={`flex items-start gap-1.5 text-xs ${data.lastTest.ok ? "text-emerald-700" : "text-rose-700"}`}>
                    {data.lastTest.ok ? <CheckCircle2 size={14} className="mt-px shrink-0" /> : <XCircle size={14} className="mt-px shrink-0" />}
                    <span>
                      {data.lastTest.detail} <span className="text-slate-400">({new Date(data.lastTest.at).toLocaleString()})</span>
                    </span>
                  </span>
                )}
              </div>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
              <h2 className="text-lg font-bold text-slate-900">Evaluation</h2>
              <div className="mt-4 space-y-2.5">
                <Toggle
                  label="Enable AI evaluation"
                  hint="Allow AI to suggest marks for written answers. When off, reviewers mark them manually."
                  checked={form.enabled}
                  onChange={(enabled) => setForm({ ...form, enabled })}
                  disabled={saving}
                />
                <Toggle
                  label="Evaluate automatically after submission"
                  hint="Queue every answered written question as soon as a candidate submits. Unanswered questions always get 0 marks without an AI call."
                  checked={form.autoEvaluate}
                  onChange={(autoEvaluate) => setForm({ ...form, autoEvaluate })}
                  disabled={saving || !form.enabled}
                />
              </div>
              <ul className="mt-4 space-y-1.5 text-xs leading-5 text-slate-500">
                <li className="flex gap-2"><Sparkles size={14} className="mt-0.5 shrink-0 text-primary-500" /> AI marks are suggestions: they count only after a reviewer approves or changes them.</li>
                <li className="flex gap-2"><Sparkles size={14} className="mt-0.5 shrink-0 text-primary-500" /> Requests are queued and retried automatically on timeouts and rate limits; a failure never affects the candidate&apos;s submission.</li>
              </ul>
              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setForm({ enabled: data.enabled, autoEvaluate: data.autoEvaluate, model: data.modelOverride ?? "" })}
                  disabled={!dirty || saving}
                  className="inline-flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-40"
                >
                  <RotateCcw size={16} /> Discard changes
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
            </section>
          </div>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <h2 className="text-lg font-bold text-slate-900">API usage</h2>
            <p className="mt-1 text-sm text-slate-500">
              Evaluation requests sent to {data.providerLabel}
              {usage.lastEvaluatedAt && <> · last evaluation {new Date(usage.lastEvaluatedAt).toLocaleString()}</>}
            </p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Tile label="Evaluations" value={n(usage.evaluations)} note={`${n(usage.completed)} completed · ${n(usage.failed)} failed · ${n(usage.queued)} in queue`} />
              <Tile label="API requests" value={n(usage.apiRequests)} note="Including automatic retries" />
              <Tile label="Tokens used" value={n(usage.totalTokens)} note={`${n(usage.promptTokens)} input · ${n(usage.completionTokens)} output`} />
              <Tile label="Average response" value={usage.averageLatencyMs === null ? "—" : `${(usage.averageLatencyMs / 1000).toFixed(1)} s`} note="Per completed evaluation" />
              <Tile label="Last 24 hours" value={n(usage.last24Hours.evaluations)} note={`${n(usage.last24Hours.tokens)} tokens`} />
              <Tile label="Last 30 days" value={n(usage.last30Days.evaluations)} note={`${n(usage.last30Days.tokens)} tokens`} />
            </div>
          </section>

          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="px-5 pb-3 pt-5 sm:px-6">
              <h2 className="text-lg font-bold text-slate-900">Failed evaluations</h2>
              <p className="mt-1 text-sm text-slate-500">Answers the AI couldn&apos;t evaluate after all retries. Reviewers can still mark them manually.</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-sm">
                <thead className="bg-slate-50 text-left text-xs uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-5 py-3">When</th>
                    <th className="px-5 py-3">Exam & question</th>
                    <th className="px-5 py-3">Candidate</th>
                    <th className="px-5 py-3">Error</th>
                    <th className="px-5 py-3 text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {failures.items.map((f) => (
                    <tr key={f.id} className="align-top">
                      <td className="whitespace-nowrap px-5 py-3 text-slate-600">
                        {new Date(f.createdAt).toLocaleString()}
                        <span className="block text-xs text-slate-400">{f.attempts} attempt{f.attempts === 1 ? "" : "s"} · {f.trigger.toLowerCase()}</span>
                      </td>
                      <td className="px-5 py-3">
                        <span className="font-semibold text-slate-900">{f.examTitle}</span>
                        <span className="mt-0.5 block text-xs text-slate-500">{f.question}</span>
                      </td>
                      <td className="px-5 py-3 text-slate-700">{f.candidateName}</td>
                      <td className="max-w-xs px-5 py-3 text-xs text-rose-700">{f.error}</td>
                      <td className="px-5 py-3 text-center">
                        {f.canRetry ? (
                          <button
                            type="button"
                            onClick={() => void retry(f.id)}
                            disabled={Boolean(retrying) || !data.available}
                            title={data.available ? "Evaluate this answer again" : data.reason ?? undefined}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-primary-300 hover:text-primary-700 disabled:opacity-50"
                          >
                            {retrying === f.id ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />} Retry
                          </button>
                        ) : (
                          <span className="text-xs text-slate-400">Re-evaluated since</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!failures.items.length && (
                <p className="px-6 py-10 text-center text-sm text-slate-500">
                  {failures.loading ? "Loading…" : failures.error ? failures.error : "No failed evaluations."}
                </p>
              )}
            </div>
            <Pagination
              page={failures.page}
              pageSize={failures.pageSize}
              total={failures.total}
              onPageChange={failures.setPage}
              onPageSizeChange={failures.setPageSize}
              loading={failures.loading}
              label="failed evaluations"
            />
          </section>
        </>
      )}
    </div>
  );
}
