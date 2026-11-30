"use client";

import { useEffect, useState, type FormEvent } from "react";
import toast from "react-hot-toast";
import { AlertCircle, Loader2, Lock, Save } from "lucide-react";
import { patch, request } from "@/lib/api";
import { useSession } from "@/lib/session";
import {
  MAX_PASSING_YEAR,
  MIN_PASSING_YEAR,
  PASSING_YEARS,
  PHONE_PATTERN,
} from "@/lib/candidateFields";
import PageHeader from "@/components/candidate/PageHeader";
import ProfilePhotoInput from "@/components/ProfilePhotoInput";
import SkillsInput, { parseSkills } from "@/components/SkillsInput";
import DegreeSelect from "@/components/DegreeSelect";

type ProfileResponse = {
  name: string;
  email: string;
  phone?: string | null;
  headline?: string | null;
  skills?: string | null;
  education?: string | null;
  experience?: string | null;
  lastDegree?: string | null;
  passingYear?: number | null;
  imageUrl?: string | null;
};

type FormState = {
  name: string;
  phone: string;
  headline: string;
  skills: string[];
  lastDegree: string;
  passingYear: string;
  education: string;
  experience: string;
};

type Errors = Partial<Record<keyof FormState, string>>;

function toForm(data: ProfileResponse): FormState {
  return {
    name: data.name ?? "",
    phone: data.phone ?? "",
    headline: data.headline ?? "",
    skills: parseSkills(data.skills),
    lastDegree: data.lastDegree ?? "",
    passingYear: data.passingYear ? String(data.passingYear) : "",
    education: data.education ?? "",
    experience: data.experience ?? "",
  };
}

function validate(form: FormState): Errors {
  const errors: Errors = {};
  if (form.name.trim().length < 2) errors.name = "Enter your full name";
  if (form.name.length > 100) errors.name = "Name is too long";
  if (form.phone.trim() && !PHONE_PATTERN.test(form.phone.trim()))
    errors.phone = "Enter a valid phone number";
  if (form.headline.length > 200) errors.headline = "Keep the headline under 200 characters";
  if (form.lastDegree.trim() && form.lastDegree.trim().length < 2)
    errors.lastDegree = "Enter your degree";
  const year = Number(form.passingYear);
  if (form.passingYear && (year < MIN_PASSING_YEAR || year > MAX_PASSING_YEAR))
    errors.passingYear = "Select a valid year";
  if (form.education.length > 10000) errors.education = "Too long";
  if (form.experience.length > 10000) errors.experience = "Too long";
  return errors;
}

const fieldClass = (error?: string) =>
  `w-full rounded-xl border bg-white px-3.5 py-3 text-sm text-slate-900 outline-none focus:border-primary-400 focus:ring-4 focus:ring-primary-50 disabled:bg-slate-50 ${
    error ? "border-rose-300" : "border-slate-200"
  }`;

function Field({
  label,
  htmlFor,
  error,
  children,
  className = "",
}: {
  label: string;
  htmlFor?: string;
  error?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={className}>
      <label htmlFor={htmlFor} className="mb-2 block text-sm font-semibold text-slate-700">
        {label}
      </label>
      {children}
      {error && <p className="mt-1.5 text-xs text-rose-600">{error}</p>}
    </div>
  );
}

export default function Profile() {
  const { refresh } = useSession();
  const [email, setEmail] = useState("");
  const [photo, setPhoto] = useState("");
  const [form, setForm] = useState<FormState | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [loadError, setLoadError] = useState("");
  const [saving, setSaving] = useState(false);
  const [savingPhoto, setSavingPhoto] = useState(false);

  useEffect(() => {
    request<ProfileResponse>("/profile")
      .then((data) => {
        setEmail(data.email);
        setPhoto(data.imageUrl ?? "");
        setForm(toForm(data));
      })
      .catch((err) =>
        setLoadError(err instanceof Error ? err.message : "Unable to load your profile"),
      );
  }, []);

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((prev) => (prev ? { ...prev, [key]: value } : prev));
    setErrors((prev) => ({ ...prev, [key]: undefined }));
  }

  // A new photo is saved immediately and overwrites the previous one.
  async function changePhoto(dataUrl: string) {
    if (!dataUrl) return;
    const previous = photo;
    setPhoto(dataUrl);
    setSavingPhoto(true);
    try {
      await patch("/profile", { imageUrl: dataUrl });
      await refresh();
      toast.success("Profile photo updated");
    } catch (err) {
      setPhoto(previous);
      toast.error(err instanceof Error ? err.message : "Unable to update photo");
    } finally {
      setSavingPhoto(false);
    }
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!form || saving) return;

    const validation = validate(form);
    setErrors(validation);
    if (Object.keys(validation).length) {
      toast.error("Please fix the highlighted fields");
      return;
    }

    setSaving(true);
    try {
      const updated = await patch<ProfileResponse>("/profile", {
        name: form.name.trim(),
        phone: form.phone.trim() || null,
        headline: form.headline.trim() || null,
        skills: form.skills.length ? form.skills.join(", ") : null,
        lastDegree: form.lastDegree.trim() || null,
        passingYear: form.passingYear ? Number(form.passingYear) : null,
        education: form.education.trim() || null,
        experience: form.experience.trim() || null,
      });
      setForm(toForm(updated));
      await refresh();
      toast.success("Profile updated successfully");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Unable to save your profile");
    } finally {
      setSaving(false);
    }
  }

  if (loadError) {
    return (
      <div className="mx-auto flex max-w-4xl items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
        <AlertCircle size={18} /> {loadError}
      </div>
    );
  }

  if (!form) {
    return (
      <div className="flex items-center justify-center gap-2 py-20 text-sm text-slate-500">
        <Loader2 size={18} className="animate-spin" /> Loading profile...
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        title="My Profile"
        description="Keep your details up to date — they're used to pre-fill your job applications."
      />

      <section className="mb-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <h2 className="mb-4 text-lg font-bold text-slate-900">Profile photo</h2>
        <ProfilePhotoInput
          value={photo}
          onChange={changePhoto}
          removable={false}
          busy={savingPhoto}
        />
        <p className="mt-2 text-xs text-slate-500">
          Choosing a new photo replaces your current one permanently.
        </p>
      </section>

      <form
        onSubmit={save}
        noValidate
        className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
      >
        <h2 className="mb-5 text-lg font-bold text-slate-900">Personal information</h2>

        <div className="grid gap-5 md:grid-cols-2">
          <Field label="Full name *" htmlFor="profile-name" error={errors.name}>
            <input
              id="profile-name"
              autoComplete="name"
              value={form.name}
              maxLength={100}
              disabled={saving}
              onChange={(e) => update("name", e.target.value)}
              className={fieldClass(errors.name)}
            />
          </Field>

          <Field label="Email address" htmlFor="profile-email">
            <div className="relative">
              <input
                id="profile-email"
                value={email}
                readOnly
                className={`${fieldClass()} bg-slate-50 pr-10 text-slate-500`}
              />
              <Lock size={15} className="absolute right-3.5 top-3.5 text-slate-400" />
            </div>
          </Field>

          <Field label="Phone number" htmlFor="profile-phone" error={errors.phone}>
            <input
              id="profile-phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              placeholder="+880 1XXX-XXXXXX"
              value={form.phone}
              disabled={saving}
              onChange={(e) => update("phone", e.target.value)}
              className={fieldClass(errors.phone)}
            />
          </Field>

          <Field label="Professional headline" htmlFor="profile-headline" error={errors.headline}>
            <input
              id="profile-headline"
              placeholder="e.g. Frontend Developer"
              value={form.headline}
              maxLength={200}
              disabled={saving}
              onChange={(e) => update("headline", e.target.value)}
              className={fieldClass(errors.headline)}
            />
          </Field>
        </div>

        <h2 className="mb-5 mt-8 border-t border-slate-100 pt-6 text-lg font-bold text-slate-900">
          Professional details
        </h2>

        <div className="grid gap-5 md:grid-cols-2">
          <Field label="Skills" htmlFor="profile-skills" className="md:col-span-2">
            <SkillsInput
              id="profile-skills"
              value={form.skills}
              onChange={(skills) => update("skills", skills)}
              disabled={saving}
            />
          </Field>

          <Field label="Last educational degree" htmlFor="profile-degree" error={errors.lastDegree}>
            <DegreeSelect
              id="profile-degree"
              value={form.lastDegree}
              onChange={(degree) => update("lastDegree", degree)}
              disabled={saving}
              className={fieldClass(errors.lastDegree)}
            />
          </Field>

          <Field label="Passing year" htmlFor="profile-year" error={errors.passingYear}>
            <select
              id="profile-year"
              value={form.passingYear}
              disabled={saving}
              onChange={(e) => update("passingYear", e.target.value)}
              className={fieldClass(errors.passingYear)}
            >
              <option value="">Select year</option>
              {PASSING_YEARS.map((year) => (
                <option key={year} value={year}>
                  {year}
                </option>
              ))}
            </select>
          </Field>

          <Field label="Education details" htmlFor="profile-education" error={errors.education} className="md:col-span-2">
            <textarea
              id="profile-education"
              rows={4}
              value={form.education}
              disabled={saving}
              onChange={(e) => update("education", e.target.value)}
              className={`resize-y ${fieldClass(errors.education)}`}
            />
          </Field>

          <Field label="Experience" htmlFor="profile-experience" error={errors.experience} className="md:col-span-2">
            <textarea
              id="profile-experience"
              rows={5}
              value={form.experience}
              disabled={saving}
              onChange={(e) => update("experience", e.target.value)}
              className={`resize-y ${fieldClass(errors.experience)}`}
            />
          </Field>
        </div>

        <div className="mt-8 flex flex-col-reverse gap-3 border-t border-slate-100 pt-6 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-slate-500">
            Changes are also reflected in the talent pool.
          </p>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary-700 px-6 py-3 text-sm font-bold text-white hover:bg-primary-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving ? <Loader2 size={18} className="animate-spin" /> : <Save size={18} />}
            {saving ? "Saving..." : "Save changes"}
          </button>
        </div>
      </form>
    </div>
  );
}
