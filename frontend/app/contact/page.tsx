"use client";

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import toast from "react-hot-toast";
import { CheckCircle2, GraduationCap, Headset, Loader2, Mail, MessageCircle, Phone, Send, UserRound, type LucideIcon } from "lucide-react";
import { post } from "@/lib/api";
import { useSession } from "@/lib/session";
import { EXAM_CONTACT, GENERAL_CONTACT, telLink, whatsappLink } from "@/lib/contact";

type Form = { name: string; email: string; phone: string; message: string; website: string };
type Errors = Partial<Record<keyof Form, string>>;

const MAX_MESSAGE = 2000;
const empty: Form = { name: "", email: "", phone: "", message: "", website: "" };

// Same rules as the API (backend/src/routes/contact.ts).
function validate(f: Form): Errors {
  const e: Errors = {};
  if (f.name.trim().length < 2) e.name = "Enter your name";
  else if (f.name.trim().length > 100) e.name = "Name is too long";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) e.email = "Enter a valid email address";
  if (!/^\+?[0-9\s\-()]{7,20}$/.test(f.phone.trim())) e.phone = "Enter a valid phone number";
  if (f.message.trim().length < 10) e.message = "Write at least 10 characters";
  else if (f.message.trim().length > MAX_MESSAGE) e.message = "Keep your message under 2,000 characters";
  return e;
}

const field =
  "h-11 w-full rounded-xl border bg-white px-3.5 text-sm text-slate-800 outline-none transition focus:border-primary-400 focus:ring-4 focus:ring-primary-50";

function ContactRow({ icon: Icon, label, value, href, external }: { icon: LucideIcon; label: string; value: string; href?: string; external?: boolean }) {
  const content = (
    <>
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary-50 text-primary-700">
        <Icon size={18} />
      </span>
      <span className="min-w-0">
        <span className="block text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</span>
        <span className="block break-words font-semibold text-slate-900">{value}</span>
      </span>
    </>
  );
  return href ? (
    <a
      href={href}
      {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
      className="flex items-center gap-3 rounded-xl p-2 -m-2 transition hover:bg-slate-50"
    >
      {content}
    </a>
  ) : (
    <div className="flex items-center gap-3">{content}</div>
  );
}

function InfoCard({ icon: Icon, title, subtitle, children }: { icon: LucideIcon; title: string; subtitle: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex items-start gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary-600 text-white">
          <Icon size={20} />
        </span>
        <div>
          <h2 className="text-lg font-bold text-slate-900">{title}</h2>
          <p className="mt-0.5 text-sm text-slate-500">{subtitle}</p>
        </div>
      </div>
      <div className="mt-5 space-y-4">{children}</div>
    </section>
  );
}

export default function ContactPage() {
  const { user } = useSession();
  const [form, setForm] = useState<Form>(empty);
  const [errors, setErrors] = useState<Errors>({});
  const [sending, setSending] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);

  // Signed-in users don't need to type their details again.
  useEffect(() => {
    if (!user) return;
    setForm((f) => ({
      ...f,
      name: f.name || user.name || "",
      email: f.email || user.email || "",
      phone: f.phone || (user as { phone?: string | null }).phone || "",
    }));
  }, [user]);

  const set = (key: keyof Form, value: string) => {
    setForm((f) => ({ ...f, [key]: value }));
    if (errors[key]) setErrors((e) => ({ ...e, [key]: undefined }));
  };

  async function submit(e: FormEvent) {
    e.preventDefault();
    const found = validate(form);
    setErrors(found);
    if (Object.keys(found).length) return toast.error("Please check the highlighted fields");
    setSending(true);
    try {
      await post("/contact", {
        name: form.name.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        message: form.message.trim(),
        website: form.website,
      });
      setSentTo(form.email.trim());
      setForm((f) => ({ ...f, message: "" }));
      toast.success("Message sent");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Your message couldn't be sent");
    } finally {
      setSending(false);
    }
  }

  const input = (key: keyof Form) => `${field} ${errors[key] ? "border-rose-400" : "border-slate-200"}`;
  const error = (key: keyof Form) =>
    errors[key] ? (
      <span id={`${key}-error`} className="mt-1 block text-xs font-medium text-rose-600">
        {errors[key]}
      </span>
    ) : null;

  return (
    <div className="space-y-8">
      <section className="relative overflow-hidden rounded-3xl bg-slate-950 px-6 py-10 text-white sm:px-10 sm:py-12">
        <div className="pointer-events-none absolute -right-16 -top-20 h-72 w-72 rounded-full bg-primary-500/20 blur-3xl" />
        <div className="relative max-w-2xl">
          <p className="inline-flex items-center gap-2 rounded-full border border-[rgba(255,255,255,0.15)] bg-[rgba(255,255,255,0.08)] px-3 py-1.5 text-xs font-bold uppercase tracking-widest text-primary-200">
            <Headset size={14} /> Contact Us
          </p>
          <h1 className="mt-5 text-3xl font-bold tracking-tight sm:text-4xl">We&apos;re here to help</h1>
          <p className="mt-3 text-sm leading-7 text-slate-300">
            Questions about jobs, your application or an online exam? Call or WhatsApp us, or send a message and our team will get back to you.
          </p>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-5">
        <div className="space-y-6 lg:col-span-2">
          <InfoCard icon={Phone} title="General information" subtitle="Jobs, applications and your account">
            <ContactRow icon={Phone} label="Phone" value={GENERAL_CONTACT.phone} href={telLink(GENERAL_CONTACT.phone)} />
            <ContactRow icon={MessageCircle} label="WhatsApp" value={GENERAL_CONTACT.whatsapp} href={whatsappLink(GENERAL_CONTACT.whatsapp)} external />
            <ContactRow icon={Mail} label="Email" value={GENERAL_CONTACT.email} href={`mailto:${GENERAL_CONTACT.email}`} />
          </InfoCard>

          <InfoCard icon={GraduationCap} title="Exam related issues" subtitle="Problems opening or taking an online exam">
            <ContactRow icon={UserRound} label="Name" value={EXAM_CONTACT.name} />
            <ContactRow icon={Phone} label="Phone" value={EXAM_CONTACT.phone} href={telLink(EXAM_CONTACT.phone)} />
            <ContactRow icon={MessageCircle} label="WhatsApp" value={EXAM_CONTACT.whatsapp} href={whatsappLink(EXAM_CONTACT.whatsapp)} external />
          </InfoCard>
        </div>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8 lg:col-span-3">
          <h2 className="text-xl font-bold text-slate-900">Send us a message</h2>
          <p className="mt-1 text-sm text-slate-500">Fill in the form and our recruitment team will reply by email or phone.</p>

          {sentTo && (
            <div role="status" className="mt-5 flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
              <CheckCircle2 size={20} className="mt-0.5 shrink-0 text-emerald-600" />
              <span>
                <strong className="font-semibold">Thank you — your message was sent.</strong> We&apos;ll get back to you at {sentTo}.
              </span>
            </div>
          )}

          <form onSubmit={submit} noValidate className="mt-6 space-y-4">
            <label className="block">
              <span className="mb-1.5 block text-sm font-semibold text-slate-700">Name</span>
              <input
                className={input("name")}
                value={form.name}
                onChange={(e) => set("name", e.target.value)}
                autoComplete="name"
                maxLength={100}
                aria-invalid={Boolean(errors.name)}
                aria-describedby={errors.name ? "name-error" : undefined}
                placeholder="Your full name"
              />
              {error("name")}
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1.5 block text-sm font-semibold text-slate-700">Email</span>
                <input
                  type="email"
                  className={input("email")}
                  value={form.email}
                  onChange={(e) => set("email", e.target.value)}
                  autoComplete="email"
                  maxLength={200}
                  aria-invalid={Boolean(errors.email)}
                  aria-describedby={errors.email ? "email-error" : undefined}
                  placeholder="you@example.com"
                />
                {error("email")}
              </label>
              <label className="block">
                <span className="mb-1.5 block text-sm font-semibold text-slate-700">Phone</span>
                <input
                  type="tel"
                  className={input("phone")}
                  value={form.phone}
                  onChange={(e) => set("phone", e.target.value)}
                  autoComplete="tel"
                  maxLength={20}
                  aria-invalid={Boolean(errors.phone)}
                  aria-describedby={errors.phone ? "phone-error" : undefined}
                  placeholder="01XXXXXXXXX"
                />
                {error("phone")}
              </label>
            </div>
            <label className="block">
              <span className="mb-1.5 flex items-center justify-between text-sm font-semibold text-slate-700">
                Message
                <span className={`text-xs font-normal ${form.message.length > MAX_MESSAGE ? "text-rose-600" : "text-slate-400"}`}>
                  {form.message.length.toLocaleString()} / {MAX_MESSAGE.toLocaleString()}
                </span>
              </span>
              <textarea
                className={`${input("message")} h-auto min-h-[150px] py-3 leading-6`}
                value={form.message}
                onChange={(e) => set("message", e.target.value)}
                rows={6}
                aria-invalid={Boolean(errors.message)}
                aria-describedby={errors.message ? "message-error" : undefined}
                placeholder="How can we help you?"
              />
              {error("message")}
            </label>
            {/* Spam trap: hidden from people, filled in by bots. */}
            <input
              type="text"
              name="website"
              value={form.website}
              onChange={(e) => set("website", e.target.value)}
              tabIndex={-1}
              autoComplete="off"
              aria-hidden="true"
              className="absolute -left-[9999px] h-0 w-0 opacity-0"
            />
            <button
              type="submit"
              disabled={sending}
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary-600 px-6 text-sm font-semibold text-white transition hover:bg-primary-700 disabled:opacity-60 sm:w-auto"
            >
              {sending ? <Loader2 size={17} className="animate-spin" /> : <Send size={17} />}
              {sending ? "Sending…" : "Submit"}
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
