"use client";

import { useEffect, useRef, useState } from "react";
import toast from "react-hot-toast";
import { Eye, Loader2, RotateCcw, Save } from "lucide-react";
import { post, request } from "@/lib/api";
import Modal from "@/components/admin/Modal";
import { useDialog } from "@/lib/dialog";

type Template = {
  key: string;
  name: string;
  description: string;
  automatic: boolean;
  required: boolean;
  variables: { name: string; description: string }[];
  subject: string;
  body: string;
  enabled: boolean;
  customized: boolean;
  updatedAt: string | null;
};

type Draft = { subject: string; body: string; enabled: boolean };
type Preview = { subject: string; html: string; sample: string | null };

const field =
  "w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-800 outline-none focus:border-primary-400 focus:ring-4 focus:ring-primary-50";
const VARIABLE = /\{\{\s*([a-z_]+)\s*\}\}/g;

export default function EmailTemplatesPanel() {
  const dialog = useDialog();
  const [templates, setTemplates] = useState<Template[] | null>(null);
  const [selectedKey, setSelectedKey] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState<"save" | "reset" | "preview" | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState("");
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const lastField = useRef<"subject" | "body">("body");
  const subjectRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    request<Template[]>("/admin/settings/email/templates")
      .then((list) => {
        setTemplates(list);
        if (list[0]) select(list[0]);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Unable to load templates"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const current = templates?.find((t) => t.key === selectedKey) ?? null;
  const dirty = Boolean(
    current && draft && (draft.subject !== current.subject || draft.body !== current.body || draft.enabled !== current.enabled),
  );

  function select(template: Template) {
    setSelectedKey(template.key);
    setDraft({ subject: template.subject, body: template.body, enabled: template.enabled });
  }

  async function choose(template: Template) {
    if (template.key === selectedKey) return;
    if (
      dirty &&
      !(await dialog.confirm({
        title: "Discard unsaved changes?",
        message: "Your changes to this template haven't been saved and will be lost.",
        confirmLabel: "Discard changes",
        cancelLabel: "Keep editing",
        tone: "danger",
      }))
    )
      return;
    select(template);
  }

  function replaceTemplate(updated: Template) {
    setTemplates((list) => list?.map((t) => (t.key === updated.key ? updated : t)) ?? list);
    select(updated);
  }

  // Inserts {{name}} at the cursor of the subject or body, whichever was last used.
  function insertVariable(name: string) {
    if (!draft) return;
    const token = `{{${name}}}`;
    const key = lastField.current;
    const element = key === "subject" ? subjectRef.current : bodyRef.current;
    const value = draft[key];
    const start = element?.selectionStart ?? value.length;
    const end = element?.selectionEnd ?? value.length;
    setDraft({ ...draft, [key]: value.slice(0, start) + token + value.slice(end) });
    requestAnimationFrame(() => {
      element?.focus();
      element?.setSelectionRange(start + token.length, start + token.length);
    });
  }

  const unknown = (() => {
    if (!current || !draft) return [];
    const allowed = new Set(current.variables.map((v) => v.name));
    const used = [...`${draft.subject}\n${draft.body}`.matchAll(VARIABLE)].map((m) => m[1]);
    return [...new Set(used.filter((v) => !allowed.has(v)))];
  })();

  function checkDraft() {
    if (!draft) return false;
    if (!draft.subject.trim()) return toast.error("Subject is required"), false;
    if (draft.subject.length > 200) return toast.error("Subject must be at most 200 characters"), false;
    if (!draft.body.trim()) return toast.error("Email body is required"), false;
    if (unknown.length) return toast.error(`Unknown variables: ${unknown.map((v) => `{{${v}}}`).join(", ")}`), false;
    return true;
  }

  async function save() {
    if (!current || !checkDraft()) return;
    setBusy("save");
    try {
      const updated = await request<Template>(`/admin/settings/email/templates/${current.key}`, {
        method: "PUT",
        body: JSON.stringify(draft),
      });
      replaceTemplate(updated);
      toast.success(`"${updated.name}" template saved`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Unable to save template");
    } finally {
      setBusy(null);
    }
  }

  async function reset() {
    if (
      !current ||
      !(await dialog.confirm({
        title: "Reset to the default text?",
        message: `"${current.name}" will go back to the original wording. Your changes will be lost.`,
        confirmLabel: "Reset template",
        tone: "danger",
      }))
    )
      return;
    setBusy("reset");
    try {
      const updated = await post<Template>(`/admin/settings/email/templates/${current.key}/reset`, {});
      replaceTemplate(updated);
      toast.success("Template reset to default");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Unable to reset template");
    } finally {
      setBusy(null);
    }
  }

  async function showPreview() {
    if (!current || !checkDraft()) return;
    setBusy("preview");
    try {
      setPreview(
        await post<Preview>(`/admin/settings/email/templates/${current.key}/preview`, {
          subject: draft!.subject,
          body: draft!.body,
        }),
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Unable to preview");
    } finally {
      setBusy(null);
    }
  }

  if (error) return <p className="rounded-xl bg-rose-50 p-4 text-sm text-rose-700">{error}</p>;
  if (!templates || !current || !draft)
    return (
      <p className="flex items-center gap-2 p-6 text-sm text-slate-500">
        <Loader2 size={16} className="animate-spin" /> Loading templates…
      </p>
    );

  return (
    <div className="grid gap-6 lg:grid-cols-[280px_minmax(0,1fr)]">
      <nav aria-label="Email templates" className="space-y-1.5">
        {templates.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => choose(t)}
            aria-current={t.key === selectedKey ? "true" : undefined}
            className={`w-full rounded-xl border px-3.5 py-3 text-left transition ${t.key === selectedKey ? "border-primary-300 bg-primary-50/70" : "border-slate-200 hover:border-primary-200"}`}
          >
            <span className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-slate-900">{t.name}</span>
              <span className={`h-2 w-2 shrink-0 rounded-full ${t.enabled ? "bg-emerald-500" : "bg-slate-300"}`} title={t.enabled ? "On" : "Off"} />
            </span>
            <span className="mt-1 flex flex-wrap gap-1.5 text-[11px] font-semibold">
              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-600">{t.required ? "Always sent" : t.automatic ? "Automatic" : "Sent by admin"}</span>
              {t.customized && <span className="rounded bg-primary-100 px-1.5 py-0.5 text-primary-700">Customized</span>}
            </span>
          </button>
        ))}
      </nav>

      <div className="min-w-0 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-lg font-bold text-slate-900">{current.name}</h3>
            <p className="text-sm text-slate-500">{current.description}</p>
          </div>
          {current.required ? (
            <span className="rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700" title="Needed for account access, so it can't be turned off">
              Always sent
            </span>
          ) : (
            <label className="flex items-center gap-2 text-sm font-semibold text-slate-700">
              <input
                type="checkbox"
                role="switch"
                checked={draft.enabled}
                onChange={(e) => setDraft({ ...draft, enabled: e.target.checked })}
                className="h-4 w-4 accent-primary-600"
              />
              Send this email
            </label>
          )}
        </div>

        <label className="block">
          <span className="mb-1.5 block text-sm font-semibold text-slate-700">Subject</span>
          <input
            ref={subjectRef}
            className={`${field} h-11`}
            maxLength={200}
            value={draft.subject}
            onFocus={() => (lastField.current = "subject")}
            onChange={(e) => setDraft({ ...draft, subject: e.target.value })}
          />
        </label>

        <label className="block">
          <span className="mb-1.5 block text-sm font-semibold text-slate-700">Email body</span>
          <textarea
            ref={bodyRef}
            rows={16}
            maxLength={20000}
            className={`${field} resize-y py-3 font-mono text-[13px] leading-6`}
            value={draft.body}
            onFocus={() => (lastField.current = "body")}
            onChange={(e) => setDraft({ ...draft, body: e.target.value })}
          />
          <span className="mt-1 block text-xs text-slate-500">Plain text. Links become clickable; blank lines separate paragraphs.</span>
        </label>

        {unknown.length > 0 && (
          <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">
            Not available in this template: {unknown.map((v) => `{{${v}}}`).join(", ")}
          </p>
        )}

        <div>
          <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">Variables — click to insert</p>
          <div className="flex flex-wrap gap-1.5">
            {current.variables.map((v) => (
              <button
                key={v.name}
                type="button"
                title={v.description}
                onClick={() => insertVariable(v.name)}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-xs text-slate-700 hover:border-primary-300 hover:text-primary-700"
              >
                {`{{${v.name}}}`}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
          <button
            type="button"
            disabled={!current.customized || busy !== null}
            onClick={() => void reset()}
            className="inline-flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-40"
          >
            {busy === "reset" ? <Loader2 size={16} className="animate-spin" /> : <RotateCcw size={16} />} Reset to default
          </button>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void showPreview()}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              {busy === "preview" ? <Loader2 size={16} className="animate-spin" /> : <Eye size={16} />} Preview
            </button>
            <button
              type="button"
              disabled={!dirty || busy !== null}
              onClick={() => void save()}
              className="inline-flex items-center gap-2 rounded-xl bg-primary-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-primary-700 disabled:opacity-50"
            >
              {busy === "save" ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} Save template
            </button>
          </div>
        </div>
        {current.updatedAt && (
          <p className="text-xs text-slate-500">Last changed {new Date(current.updatedAt).toLocaleString()}</p>
        )}
      </div>

      {preview && (
        <Modal
          size="lg"
          title="Email preview"
          subtitle={preview.sample ? `Using the latest application: ${preview.sample}` : "No applications yet — variables show their names."}
          onClose={() => setPreview(null)}
        >
          <div className="space-y-3 p-5">
            <p className="text-sm">
              <span className="font-semibold text-slate-500">Subject: </span>
              <span className="font-semibold text-slate-900">{preview.subject}</span>
            </p>
            <iframe
              title="Email preview"
              sandbox=""
              srcDoc={preview.html}
              className="h-[60vh] w-full rounded-xl border border-slate-200"
            />
          </div>
        </Modal>
      )}
    </div>
  );
}
