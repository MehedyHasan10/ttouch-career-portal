"use client";

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import toast from "react-hot-toast";
import { Eye, EyeOff, Loader2, MailCheck, Save, Send, ServerCog } from "lucide-react";
import { post, request } from "@/lib/api";

type Encryption = "NONE" | "TLS" | "SSL";

export type EmailSettingsView = {
  notificationsEnabled: boolean;
  host: string;
  port: number | null;
  username: string;
  hasPassword: boolean;
  encryption: Encryption;
  fromName: string;
  fromEmail: string;
  replyTo: string;
  companyName: string;
  effectiveCompanyName: string;
  updatedAt: string | null;
  source: "database" | "environment" | "none";
  environmentHost: string | null;
};

type Form = {
  notificationsEnabled: boolean;
  host: string;
  port: string;
  username: string;
  password: string;
  clearPassword: boolean;
  encryption: Encryption;
  fromName: string;
  fromEmail: string;
  replyTo: string;
  companyName: string;
};

type Errors = Partial<Record<keyof Form, string>>;

const DEFAULT_PORTS: Record<Encryption, number> = { NONE: 25, TLS: 587, SSL: 465 };
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const HOST = /^[a-zA-Z0-9.-]+$/;

const field =
  "h-11 w-full rounded-xl border bg-white px-3.5 text-sm text-slate-800 outline-none focus:border-primary-400 focus:ring-4 focus:ring-primary-50 disabled:bg-slate-50";

function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-semibold text-slate-700">{label}</span>
      {children}
      {error ? (
        <span className="mt-1 block text-xs text-rose-600">{error}</span>
      ) : (
        hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>
      )}
    </label>
  );
}

const toForm = (s: EmailSettingsView): Form => ({
  notificationsEnabled: s.notificationsEnabled,
  host: s.host,
  port: s.port ? String(s.port) : "",
  username: s.username,
  password: "",
  clearPassword: false,
  encryption: s.encryption,
  fromName: s.fromName,
  fromEmail: s.fromEmail,
  replyTo: s.replyTo,
  companyName: s.companyName,
});

function validate(form: Form): Errors {
  const errors: Errors = {};
  const host = form.host.trim();
  if (host && !HOST.test(host)) errors.host = "Use a host name such as smtp.gmail.com";
  if (form.port) {
    const port = Number(form.port);
    if (!Number.isInteger(port) || port < 1 || port > 65535) errors.port = "Port must be between 1 and 65535";
  }
  if (host && !form.fromEmail.trim()) errors.fromEmail = "Sender email is required when an SMTP host is set";
  else if (form.fromEmail.trim() && !EMAIL.test(form.fromEmail.trim())) errors.fromEmail = "Enter a valid email address";
  if (form.replyTo.trim() && !EMAIL.test(form.replyTo.trim())) errors.replyTo = "Enter a valid email address";
  if (form.fromName.length > 100) errors.fromName = "At most 100 characters";
  if (form.companyName.length > 100) errors.companyName = "At most 100 characters";
  return errors;
}

/** API body for the form (also used for test emails with unsaved values). */
const toPayload = (form: Form) => ({
  notificationsEnabled: form.notificationsEnabled,
  host: form.host.trim(),
  port: form.port ? Number(form.port) : null,
  username: form.username.trim(),
  ...(form.password ? { password: form.password } : {}),
  clearPassword: form.clearPassword,
  encryption: form.encryption,
  fromName: form.fromName.trim(),
  fromEmail: form.fromEmail.trim(),
  replyTo: form.replyTo.trim(),
  companyName: form.companyName.trim(),
});

export default function SmtpSettingsForm({ defaultTestEmail }: { defaultTestEmail: string }) {
  const [settings, setSettings] = useState<EmailSettingsView | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [showPassword, setShowPassword] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testTo, setTestTo] = useState(defaultTestEmail);
  const [testing, setTesting] = useState(false);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    request<EmailSettingsView>("/admin/settings/email")
      .then((s) => {
        setSettings(s);
        setForm(toForm(s));
      })
      .catch((e) => setLoadError(e instanceof Error ? e.message : "Unable to load email settings"));
  }, []);

  useEffect(() => setTestTo((current) => current || defaultTestEmail), [defaultTestEmail]);

  if (loadError) return <p className="rounded-xl bg-rose-50 p-4 text-sm text-rose-700">{loadError}</p>;
  if (!form || !settings)
    return (
      <p className="flex items-center gap-2 p-6 text-sm text-slate-500">
        <Loader2 size={16} className="animate-spin" /> Loading email settings…
      </p>
    );

  const update = <K extends keyof Form>(key: K, value: Form[K]) => {
    setForm((prev) => (prev ? { ...prev, [key]: value } : prev));
    setErrors((prev) => ({ ...prev, [key]: undefined }));
  };

  function changeEncryption(encryption: Encryption) {
    // Follow the usual port for the new mode unless a custom one was entered.
    const port = Number(form!.port);
    const usual = !form!.port || Object.values(DEFAULT_PORTS).includes(port);
    setForm((prev) => (prev ? { ...prev, encryption, ...(usual ? { port: String(DEFAULT_PORTS[encryption]) } : {}) } : prev));
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    const found = validate(form!);
    setErrors(found);
    if (Object.keys(found).length) return toast.error("Please fix the highlighted fields");
    setSaving(true);
    try {
      const saved = await request<EmailSettingsView>("/admin/settings/email", {
        method: "PUT",
        body: JSON.stringify(toPayload(form!)),
      });
      setSettings(saved);
      setForm(toForm(saved));
      setShowPassword(false);
      toast.success("Email settings saved");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to save");
    } finally {
      setSaving(false);
    }
  }

  async function sendTest() {
    if (!EMAIL.test(testTo.trim())) return toast.error("Enter a valid email address for the test");
    const found = validate(form!);
    setErrors(found);
    if (Object.keys(found).length) return toast.error("Please fix the highlighted fields");
    setTesting(true);
    try {
      const result = await post<{ message: string }>("/admin/settings/email/test", {
        to: testTo.trim(),
        settings: toPayload(form!),
      });
      toast.success(result.message, { duration: 6000 });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Test email failed", { duration: 8000 });
    } finally {
      setTesting(false);
    }
  }

  const sourceText = {
    database: "Emails are sent through the SMTP server saved below.",
    environment: `No server is saved here, so emails use the server's environment configuration (${settings.environmentHost}). Saving a host below takes over.`,
    none: "No SMTP server is configured. In development emails are only printed to the server console; in production they fail until a server is saved here.",
  }[settings.source];

  return (
    <form onSubmit={save} noValidate className="space-y-6">
      <div className={`flex items-start gap-3 rounded-2xl border p-4 text-sm ${settings.source === "none" ? "border-amber-200 bg-amber-50 text-amber-800" : "border-primary-100 bg-primary-50/60 text-primary-900"}`}>
        <ServerCog size={18} className="mt-0.5 shrink-0" />
        <p>{sourceText}</p>
      </div>

      <label className="flex items-start justify-between gap-4 rounded-2xl border border-slate-200 p-4">
        <span>
          <span className="block text-sm font-bold text-slate-900">Email notifications</span>
          <span className="mt-0.5 block text-xs text-slate-500">
            Candidate emails: application confirmation, shortlisting, exam invitations, interview invitations, rejection,
            exam results and job offers. Password reset emails are always sent.
          </span>
        </span>
        <input
          type="checkbox"
          role="switch"
          checked={form.notificationsEnabled}
          onChange={(e) => update("notificationsEnabled", e.target.checked)}
          className="mt-1 h-5 w-9 shrink-0 cursor-pointer accent-primary-600"
        />
      </label>

      <section className="grid gap-4 md:grid-cols-2">
        <h3 className="text-sm font-bold uppercase tracking-wide text-slate-500 md:col-span-2">SMTP server</h3>
        <Field label="SMTP host" error={errors.host} hint="Leave empty to use the server's environment configuration.">
          <input className={`${field} ${errors.host ? "border-rose-300" : "border-slate-200"}`} value={form.host} placeholder="smtp.gmail.com" autoComplete="off" onChange={(e) => update("host", e.target.value)} />
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Encryption">
            <select className={`${field} border-slate-200`} value={form.encryption} onChange={(e) => changeEncryption(e.target.value as Encryption)}>
              <option value="TLS">TLS (STARTTLS)</option>
              <option value="SSL">SSL</option>
              <option value="NONE">None</option>
            </select>
          </Field>
          <Field label="SMTP port" error={errors.port}>
            <input type="number" min={1} max={65535} className={`${field} ${errors.port ? "border-rose-300" : "border-slate-200"}`} value={form.port} placeholder={String(DEFAULT_PORTS[form.encryption])} onChange={(e) => update("port", e.target.value)} />
          </Field>
        </div>
        <Field label="SMTP username">
          <input className={`${field} border-slate-200`} value={form.username} autoComplete="off" onChange={(e) => update("username", e.target.value)} />
        </Field>
        <Field
          label="SMTP password"
          hint={settings.hasPassword ? "A password is saved and encrypted. Leave blank to keep it." : "Stored encrypted; never shown again after saving."}
        >
          <div className="relative">
            <input
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
              className={`${field} border-slate-200 pr-11`}
              value={form.password}
              disabled={form.clearPassword}
              placeholder={settings.hasPassword ? "••••••••  (saved)" : ""}
              onChange={(e) => update("password", e.target.value)}
            />
            <button type="button" onClick={() => setShowPassword((v) => !v)} aria-label={showPassword ? "Hide password" : "Show password"} className="absolute right-3 top-3 text-slate-500 hover:text-primary-700">
              {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          </div>
          {settings.hasPassword && (
            <span className="mt-1.5 flex items-center gap-2 text-xs text-slate-600">
              <input type="checkbox" checked={form.clearPassword} onChange={(e) => update("clearPassword", e.target.checked)} className="accent-rose-600" />
              Remove the saved password
            </span>
          )}
        </Field>
      </section>

      <section className="grid gap-4 md:grid-cols-2">
        <h3 className="text-sm font-bold uppercase tracking-wide text-slate-500 md:col-span-2">Sender</h3>
        <Field label="Sender name" error={errors.fromName}>
          <input className={`${field} border-slate-200`} value={form.fromName} placeholder="TTouch Careers" onChange={(e) => update("fromName", e.target.value)} />
        </Field>
        <Field label="Sender email address" error={errors.fromEmail}>
          <input type="email" className={`${field} ${errors.fromEmail ? "border-rose-300" : "border-slate-200"}`} value={form.fromEmail} placeholder="careers@example.com" onChange={(e) => update("fromEmail", e.target.value)} />
        </Field>
        <Field label="Reply-to email address" error={errors.replyTo} hint="Optional. Where candidate replies go.">
          <input type="email" className={`${field} ${errors.replyTo ? "border-rose-300" : "border-slate-200"}`} value={form.replyTo} onChange={(e) => update("replyTo", e.target.value)} />
        </Field>
        <Field label="Company name" error={errors.companyName} hint={`Used for {{company_name}} in templates. Currently "${settings.effectiveCompanyName}".`}>
          <input className={`${field} border-slate-200`} value={form.companyName} onChange={(e) => update("companyName", e.target.value)} />
        </Field>
      </section>

      <div className="flex flex-col gap-4 border-t border-slate-100 pt-5 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex flex-1 flex-col gap-2 sm:flex-row sm:items-end">
          <Field label="Send a test email to">
            <input type="email" className={`${field} border-slate-200 sm:w-72`} value={testTo} onChange={(e) => setTestTo(e.target.value)} />
          </Field>
          <button type="button" disabled={testing} onClick={() => void sendTest()} className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 hover:border-primary-200 hover:text-primary-700 disabled:opacity-50">
            {testing ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />} Send test email
          </button>
        </div>
        <button type="submit" disabled={saving} className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-primary-600 px-6 text-sm font-semibold text-white hover:bg-primary-700 disabled:opacity-50">
          {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} Save settings
        </button>
      </div>
      <p className="flex items-center gap-2 text-xs text-slate-500">
        <MailCheck size={14} /> The test uses the values in this form, including unsaved changes.
        {settings.updatedAt && ` Last saved ${new Date(settings.updatedAt).toLocaleString()}.`}
      </p>
    </form>
  );
}
