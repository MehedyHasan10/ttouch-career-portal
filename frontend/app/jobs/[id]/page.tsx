"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useParams, useRouter } from "next/navigation";
import { ApiError, request, post } from "@/lib/api";
import toast from "react-hot-toast";
import {
  BriefcaseBusiness,
  Building2,
  CalendarDays,
  FileText,
  Upload,
  Send,
  ArrowLeft,
  AlertCircle,
  CheckCircle2,
  Loader2,
  Clock3,
  X,
  LogIn,
  UserRound,
} from "lucide-react";
import Link from "next/link";
import SkillsInput, { parseSkills } from "@/components/SkillsInput";
import DegreeSelect from "@/components/DegreeSelect";
import { formatShift, formatShiftTime, readShifts, type Shift } from "@/lib/shifts";
import {
  EMAIL_PATTERN,
  MAX_CVS,
  MAX_PASSING_YEAR,
  MIN_PASSING_YEAR,
  PASSING_YEARS,
  PHONE_PATTERN,
  validateCvFile,
} from "@/lib/candidateFields";
import {
  clearPendingApplication,
  loadPendingApplication,
  savePendingApplication,
} from "@/lib/pendingApplication";

type Job = {
  id: string;
  title: string;
  description: string;
  requirements?: string | null;
  deadline: string;
  status: string;
  employmentType?: string;
  salaryMin?: number | null;
  salaryMax?: number | null;
  shifts?: unknown;
  department?: {
    name: string;
  } | null;
};

type Resume = {
  id: string;
  originalName: string;
  isDefault?: boolean;
};

type SessionUser = {
  id: string;
  name: string;
  email: string;
  imageUrl?: string | null;
};

type Profile = {
  phone?: string | null;
  skills?: string | null;
  lastDegree?: string | null;
  passingYear?: number | null;
};

type FormValues = {
  name: string;
  email: string;
  phone: string;
  skills: string[];
  lastDegree: string;
  passingYear: string;
  coverLetter: string;
  shiftId: string;
  resumeId: string;
  file: File | null;
};

type Errors = Partial<Record<keyof FormValues | "cv", string>>;

// Prevents a second auto-submit if the page remounts mid-submission.
const autoSubmitting = new Set<string>();

const emptyValues: FormValues = {
  name: "",
  email: "",
  phone: "",
  skills: [],
  lastDegree: "",
  passingYear: "",
  coverLetter: "",
  shiftId: "",
  resumeId: "",
  file: null,
};

function validate(
  values: FormValues,
  isGuest: boolean,
  canUpload: boolean,
  shifts: Shift[],
): Errors {
  const errors: Errors = {};

  if (isGuest) {
    if (values.name.trim().length < 2) errors.name = "Enter your full name";
    if (!EMAIL_PATTERN.test(values.email.trim()))
      errors.email = "Enter a valid email address";
  }

  if (!PHONE_PATTERN.test(values.phone.trim()))
    errors.phone = "Enter a valid phone number";

  if (!values.skills.length) errors.skills = "Add at least one skill";

  if (values.lastDegree.trim().length < 2)
    errors.lastDegree = "Select or enter your last degree";

  const year = Number(values.passingYear);
  if (!values.passingYear || year < MIN_PASSING_YEAR || year > MAX_PASSING_YEAR)
    errors.passingYear = "Select your passing year";

  if (values.file) {
    errors.cv = canUpload
      ? validateCvFile(values.file) || undefined
      : `You already have ${MAX_CVS} CVs. Please select one of them.`;
    if (!errors.cv) delete errors.cv;
  } else if (!values.resumeId) {
    errors.cv = "Please upload or select a CV";
  }

  if (shifts.length && !shifts.some((s) => s.id === values.shiftId))
    errors.shiftId = "Select your preferred shift";

  if (values.coverLetter.length > 5000)
    errors.coverLetter = "Cover letter must be under 5000 characters";

  return errors;
}

const inputClass = (error?: string) =>
  `w-full rounded-xl border bg-white px-3 py-3 text-sm outline-none focus:border-indigo-400 disabled:bg-slate-50 ${
    error ? "border-rose-300" : "border-slate-200"
  }`;

function FieldError({ message }: { message?: string }) {
  return message ? (
    <p className="mt-1.5 text-xs text-rose-600">{message}</p>
  ) : null;
}

export default function JobDetails() {
  const params = useParams();
  const router = useRouter();

  const id = Array.isArray(params.id)
    ? params.id[0]
    : params.id;

  const [job, setJob] = useState<Job | null>(null);
  const [user, setUser] = useState<SessionUser | null>(null);
  const [resumes, setResumes] = useState<Resume[]>([]);
  const [values, setValues] = useState<FormValues>(emptyValues);
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const [busyLabel, setBusyLabel] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [alreadyApplied, setAlreadyApplied] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [restoredNotice, setRestoredNotice] = useState("");
  const autoSubmitStarted = useRef(false);
  const canUpload = resumes.length < MAX_CVS;
  const jobShifts = readShifts(job?.shifts);

  function update<K extends keyof FormValues>(key: K, value: FormValues[K]) {
    setValues((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => ({
      ...prev,
      [key]: undefined,
      ...(key === "file" || key === "resumeId" ? { cv: undefined } : {}),
    }));
  }

  useEffect(() => {
    if (!id) return;

    let active = true;

    async function loadData() {
      let jobData: Job;

      try {
        setLoading(true);
        setError("");

        jobData = await request<Job>(
          `/jobs/${encodeURIComponent(id as string)}`
        );

        if (active) setJob(jobData);
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load job details."
          );
          setLoading(false);
        }
        return;
      }

      // Visitors may view jobs and fill in the form without logging in.
      const me = await request<{ user: SessionUser }>("/auth/me")
        .then((r) => r.user)
        .catch(() => null);

      let profile: Profile | null = null;
      let myResumes: Resume[] = [];
      let applied = false;

      if (me) {
        const [p, r, apps] = await Promise.all([
          request<Profile>("/profile").catch(() => null),
          request<Resume[]>("/resumes/mine").catch(() => []),
          request<{ jobId: string }[]>("/applications/mine").catch(() => []),
        ]);
        profile = p;
        myResumes = r;
        applied = apps.some((a) => a.jobId === id);
      }

      const pending = await loadPendingApplication(id as string);

      if (!active) return;

      const next: FormValues = {
        ...emptyValues,
        name: me?.name || "",
        email: me?.email || "",
        phone: profile?.phone || "",
        skills: parseSkills(profile?.skills),
        lastDegree: profile?.lastDegree || "",
        passingYear: profile?.passingYear ? String(profile.passingYear) : "",
        resumeId:
          (myResumes.find((r) => r.isDefault) || myResumes[0])?.id || "",
      };

      if (pending) {
        // Answers typed into the form take precedence over stored profile data.
        if (!me) {
          next.name = pending.name;
          next.email = pending.email;
        }
        next.phone = pending.phone || next.phone;
        next.skills = pending.skills.length ? pending.skills : next.skills;
        next.lastDegree = pending.lastDegree || next.lastDegree;
        next.passingYear = pending.passingYear || next.passingYear;
        next.coverLetter = pending.coverLetter;
        // Only keep a shift that still exists on the job.
        if (readShifts(jobData.shifts).some((s) => s.id === pending.shiftId))
          next.shiftId = pending.shiftId || "";
        if (pending.cv) {
          next.file = pending.cv;
          next.resumeId = "";
        }
      }

      // A restored CV can't be uploaded once the candidate is at the limit.
      let droppedFile = false;
      if (me && next.file && myResumes.length >= MAX_CVS) {
        next.file = null;
        next.resumeId =
          (myResumes.find((r) => r.isDefault) || myResumes[0])?.id || "";
        droppedFile = true;
      }

      setUser(me);
      setResumes(myResumes);
      setAlreadyApplied(applied);
      setValues(next);
      setLoading(false);

      if (!pending) return;

      if (!me) {
        setRestoredNotice("Your previously entered details have been restored.");
        return;
      }

      if (applied) {
        await clearPendingApplication();
        toast("You have already applied for this job.", { icon: "ℹ️" });
        return;
      }

      // Guard against submitting a stranger's draft left on a shared device.
      if (pending.email.trim().toLowerCase() !== me.email.toLowerCase()) {
        setRestoredNotice(
          `Your application details were restored, but they were entered with ${pending.email}. Please review them and submit as ${me.email}.`
        );
        return;
      }

      if (droppedFile) {
        setRestoredNotice(
          `Your application details were restored. You already have ${MAX_CVS} CVs, so the file you attached wasn't uploaded — please confirm which CV to use and submit.`
        );
        return;
      }

      const validation = validate(
        next,
        false,
        myResumes.length < MAX_CVS,
        readShifts(jobData.shifts),
      );
      if (Object.keys(validation).length) {
        setErrors(validation);
        setRestoredNotice(
          "Your application details were restored. Please complete the highlighted fields to submit."
        );
        return;
      }

      if (autoSubmitStarted.current || autoSubmitting.has(id as string)) return;
      autoSubmitStarted.current = true;
      autoSubmitting.add(id as string);
      try {
        await submitAuthenticated(next);
      } finally {
        autoSubmitting.delete(id as string);
      }
    }

    void loadData();

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function submitAuthenticated(form: FormValues) {
    setBusy(true);

    try {
      let cv = form.resumeId;

      if (form.file) {
        setBusyLabel("Uploading CV...");
        const formData = new FormData();
        formData.append("cv", form.file);

        const uploadedResume = await request<Resume>(
          "/resumes",
          {
            method: "POST",
            body: formData,
          }
        );

        cv = uploadedResume.id;
        // Avoid re-uploading the same file if submission needs a retry.
        setResumes((prev) => [...prev, uploadedResume]);
        setValues((prev) => ({ ...prev, file: null, resumeId: cv }));
      }

      setBusyLabel("Submitting application...");
      await post("/applications", {
        jobId: id,
        resumeId: cv,
        coverLetter: form.coverLetter.trim() || undefined,
        phone: form.phone.trim(),
        skills: form.skills,
        lastDegree: form.lastDegree.trim(),
        passingYear: Number(form.passingYear),
        shiftId: form.shiftId || undefined,
      });

      await clearPendingApplication();
      setRestoredNotice("");
      setSubmitted(true);
      toast.success("Application submitted successfully");
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        await clearPendingApplication();
        setAlreadyApplied(true);
        toast.error(err.message);
      } else if (err instanceof ApiError && err.status === 401) {
        // Session expired mid-way: keep the data and send them to sign in.
        await saveAndRedirectToLogin(form);
      } else {
        toast.error(
          err instanceof Error
            ? err.message
            : "Failed to submit application"
        );
      }
    } finally {
      setBusy(false);
      setBusyLabel("");
    }
  }

  async function saveAndRedirectToLogin(form: FormValues) {
    const savedFile = await savePendingApplication({
      jobId: id as string,
      name: form.name.trim(),
      email: form.email.trim().toLowerCase(),
      phone: form.phone.trim(),
      skills: form.skills,
      lastDegree: form.lastDegree.trim(),
      passingYear: form.passingYear,
      coverLetter: form.coverLetter,
      shiftId: form.shiftId || undefined,
      cv: form.file,
    });

    if (!savedFile)
      toast("Your browser couldn't keep the CV file — you'll need to attach it again after signing in.", {
        icon: "⚠️",
        duration: 6000,
      });

    toast.success("Sign in or create an account to finish your application", {
      id: "apply-login",
    });
    router.push(`/login?next=${encodeURIComponent(`/jobs/${id}`)}&from=apply`);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!id || !job || busy) return;

    const validation = validate(values, !user, canUpload, jobShifts);
    setErrors(validation);

    if (Object.keys(validation).length) {
      toast.error("Please fix the highlighted fields");
      return;
    }

    if (!user) {
      setBusy(true);
      setBusyLabel("Saving your details...");
      try {
        await saveAndRedirectToLogin(values);
      } finally {
        setBusy(false);
        setBusyLabel("");
      }
      return;
    }

    await submitAuthenticated(values);
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 py-20 text-slate-500">
        <Loader2 size={18} className="animate-spin" />
        Loading job details...
      </div>
    );
  }

  if (error || !job) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-rose-200 bg-rose-50 p-8 text-center">
        <AlertCircle
          size={32}
          className="mx-auto text-rose-600"
        />

        <h2 className="mt-4 text-xl font-bold text-slate-900">
          Job unavailable
        </h2>

        <p className="mt-2 text-sm text-slate-600">
          {error || "This job could not be found."}
        </p>

        <Link
          href="/jobs"
          className="mt-6 inline-flex rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white"
        >
          Browse available jobs
        </Link>
      </div>
    );
  }

  const deadlinePassed =
    new Date(job.deadline).getTime() <= Date.now();

  const canApply =
    job.status === "PUBLISHED" && !deadlinePassed;

  const disabled = !canApply || busy;

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-12">
      <Link
        href="/jobs"
        className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-indigo-700"
      >
        <ArrowLeft size={16} />
        Back to jobs
      </Link>

      <section className="rounded-3xl bg-slate-950 px-7 py-9 text-white">
        <div className="flex items-center gap-2 text-sm text-indigo-300">
          <Building2 size={16} />
          {job.department?.name || "General"}
        </div>

        <h1 className="mt-4 text-3xl font-bold md:text-4xl">
          {job.title}
        </h1>

        <div className="mt-6 flex flex-wrap gap-3">
          <span className="inline-flex items-center gap-2 rounded-lg bg-white/10 px-3 py-2 text-sm">
            <BriefcaseBusiness size={16} />
            {job.employmentType || "Full Time"}
          </span>

          <span className="inline-flex items-center gap-2 rounded-lg bg-white/10 px-3 py-2 text-sm">
            <CalendarDays size={16} />
            Deadline:{" "}
            {new Date(job.deadline).toLocaleDateString(
              "en-GB"
            )}
          </span>
        </div>

        {jobShifts.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Clock3 size={16} className="text-indigo-300" />
            {jobShifts.map((shift) => (
              <span
                key={shift.id}
                className="rounded-lg bg-indigo-500/20 px-2.5 py-1 text-xs font-medium text-indigo-100"
              >
                {formatShift(shift)}
              </span>
            ))}
          </div>
        )}

        {(job.salaryMin != null ||
          job.salaryMax != null) && (
          <p className="mt-5 text-sm text-slate-300">
            Salary:{" "}
            {job.salaryMin != null
              ? `${job.salaryMin.toLocaleString()} BDT`
              : "Negotiable"}
            {job.salaryMax != null
              ? ` – ${job.salaryMax.toLocaleString()} BDT`
              : ""}
          </p>
        )}
      </section>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_400px]">
        <article className="space-y-7 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm md:p-8">
          <section>
            <h2 className="flex items-center gap-2 text-xl font-bold text-slate-900">
              <FileText size={20} />
              Job Description
            </h2>

            <div
              className="prose prose-slate mt-4 max-w-none break-words"
              dangerouslySetInnerHTML={{
                __html: job.description,
              }}
            />
          </section>

          {job.requirements && (
            <section className="border-t border-slate-100 pt-6">
              <h2 className="text-xl font-bold text-slate-900">
                Requirements
              </h2>

              <p className="mt-4 whitespace-pre-wrap text-sm leading-7 text-slate-700">
                {job.requirements}
              </p>
            </section>
          )}
        </article>

        {submitted || alreadyApplied ? (
          <section className="space-y-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-6 text-center shadow-sm">
            <CheckCircle2 size={40} className="mx-auto text-emerald-600" />
            <h2 className="text-xl font-bold text-slate-900">
              {submitted ? "Application submitted!" : "You've already applied"}
            </h2>
            <p className="text-sm text-slate-600">
              {submitted
                ? `Thanks for applying for ${job.title}. You can track its progress from your dashboard.`
                : "Your application for this position is already on file. Track its progress from your dashboard."}
            </p>
            <div className="flex flex-col gap-2 sm:flex-row sm:justify-center">
              <Link
                href="/dashboard/applications"
                className="rounded-xl bg-indigo-700 px-5 py-3 text-sm font-semibold text-white hover:bg-indigo-800"
              >
                View my applications
              </Link>
              <Link
                href="/jobs"
                className="rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm font-semibold text-slate-700"
              >
                Browse more jobs
              </Link>
            </div>
          </section>
        ) : (
          <form
            onSubmit={submit}
            noValidate
            className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
          >
            <div>
              <h2 className="text-xl font-bold text-slate-900">
                Apply for this job
              </h2>

              <p className="mt-2 text-sm text-slate-500">
                {user
                  ? "We've filled in what we know from your profile. Complete anything missing."
                  : "Fill in your details. You'll sign in or create an account before submitting."}
              </p>
            </div>

            {!canApply && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
                Applications are closed for this position.
              </div>
            )}

            {restoredNotice && (
              <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-4 text-sm text-indigo-800">
                {restoredNotice}
              </div>
            )}

            {user ? (
              <div className="flex items-center gap-3 rounded-xl bg-slate-50 p-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-slate-200 text-slate-500">
                  {user.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={user.imageUrl} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <UserRound size={20} />
                  )}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-900">{user.name}</p>
                  <p className="truncate text-xs text-slate-500">{user.email}</p>
                </div>
              </div>
            ) : (
              <>
                <div>
                  <label htmlFor="apply-name" className="mb-2 block text-sm font-semibold text-slate-700">
                    Full name <span className="text-rose-600">*</span>
                  </label>
                  <input
                    id="apply-name"
                    autoComplete="name"
                    value={values.name}
                    disabled={disabled}
                    onChange={(e) => update("name", e.target.value)}
                    className={inputClass(errors.name)}
                  />
                  <FieldError message={errors.name} />
                </div>

                <div>
                  <label htmlFor="apply-email" className="mb-2 block text-sm font-semibold text-slate-700">
                    Email address <span className="text-rose-600">*</span>
                  </label>
                  <input
                    id="apply-email"
                    type="email"
                    autoComplete="email"
                    value={values.email}
                    disabled={disabled}
                    onChange={(e) => update("email", e.target.value)}
                    className={inputClass(errors.email)}
                  />
                  <FieldError message={errors.email} />
                </div>
              </>
            )}

            <div>
              <label htmlFor="apply-phone" className="mb-2 block text-sm font-semibold text-slate-700">
                Phone number <span className="text-rose-600">*</span>
              </label>
              <input
                id="apply-phone"
                type="tel"
                autoComplete="tel"
                inputMode="tel"
                placeholder="+880 1XXX-XXXXXX"
                value={values.phone}
                disabled={disabled}
                onChange={(e) => update("phone", e.target.value)}
                className={inputClass(errors.phone)}
              />
              <FieldError message={errors.phone} />
            </div>

            <div>
              <label htmlFor="apply-skills" className="mb-2 block text-sm font-semibold text-slate-700">
                Skills <span className="text-rose-600">*</span>
              </label>
              <SkillsInput
                id="apply-skills"
                value={values.skills}
                onChange={(skills) => update("skills", skills)}
                disabled={disabled}
                error={errors.skills}
              />
              <FieldError message={errors.skills} />
            </div>

            {jobShifts.length > 0 && (
              <fieldset>
                <legend className="mb-2 text-sm font-semibold text-slate-700">
                  Preferred shift <span className="text-rose-600">*</span>
                </legend>
                <div className="grid gap-2 sm:grid-cols-2">
                  {jobShifts.map((shift) => {
                    const selected = values.shiftId === shift.id;
                    return (
                      <label
                        key={shift.id}
                        className={`flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-2.5 text-sm transition ${
                          selected
                            ? "border-indigo-400 bg-indigo-50"
                            : errors.shiftId
                              ? "border-rose-300"
                              : "border-slate-200 hover:border-indigo-200"
                        } ${disabled ? "cursor-not-allowed opacity-60" : ""}`}
                      >
                        <input
                          type="radio"
                          name="apply-shift"
                          value={shift.id}
                          checked={selected}
                          disabled={disabled}
                          onChange={() => update("shiftId", shift.id)}
                          className="accent-indigo-700"
                        />
                        <span className="min-w-0">
                          <span className="block truncate font-semibold text-slate-800">
                            {shift.name}
                          </span>
                          <span className="block text-xs text-slate-500">
                            {formatShiftTime(shift)}
                          </span>
                        </span>
                      </label>
                    );
                  })}
                </div>
                <FieldError message={errors.shiftId} />
              </fieldset>
            )}

            <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_130px]">
              <div>
                <label htmlFor="apply-degree" className="mb-2 block text-sm font-semibold text-slate-700">
                  Last educational degree <span className="text-rose-600">*</span>
                </label>
                <DegreeSelect
                  id="apply-degree"
                  value={values.lastDegree}
                  disabled={disabled}
                  onChange={(degree) => update("lastDegree", degree)}
                  className={inputClass(errors.lastDegree)}
                />
                <FieldError message={errors.lastDegree} />
              </div>

              <div>
                <label htmlFor="apply-year" className="mb-2 block text-sm font-semibold text-slate-700">
                  Passing year <span className="text-rose-600">*</span>
                </label>
                <select
                  id="apply-year"
                  value={values.passingYear}
                  disabled={disabled}
                  onChange={(e) => update("passingYear", e.target.value)}
                  className={inputClass(errors.passingYear)}
                >
                  <option value="">Year</option>
                  {PASSING_YEARS.map((year) => (
                    <option key={year} value={year}>
                      {year}
                    </option>
                  ))}
                </select>
                <FieldError message={errors.passingYear} />
              </div>
            </div>

            {resumes.length > 0 && (
              <fieldset>
                <legend className="mb-2 flex w-full items-center justify-between gap-2 text-sm font-semibold text-slate-700">
                  <span>
                    Select a CV <span className="text-rose-600">*</span>
                  </span>
                  <span className="text-xs font-medium text-slate-500">
                    {resumes.length}/{MAX_CVS} uploaded
                  </span>
                </legend>

                <div className="space-y-2">
                  {resumes.map((resume) => {
                    const selected = !values.file && values.resumeId === resume.id;
                    return (
                      <label
                        key={resume.id}
                        className={`flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-2.5 text-sm transition ${
                          selected
                            ? "border-indigo-400 bg-indigo-50"
                            : "border-slate-200 hover:border-indigo-200"
                        } ${disabled ? "cursor-not-allowed opacity-60" : ""}`}
                      >
                        <input
                          type="radio"
                          name="apply-resume"
                          value={resume.id}
                          checked={selected}
                          disabled={disabled}
                          onChange={() => {
                            update("resumeId", resume.id);
                            update("file", null);
                          }}
                          className="accent-indigo-700"
                        />
                        <span className="min-w-0 flex-1 truncate text-slate-800">
                          {resume.originalName}
                        </span>
                        {resume.isDefault && (
                          <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                            Default
                          </span>
                        )}
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            )}

            {!canUpload ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                You&apos;ve reached the limit of {MAX_CVS} CVs, so you can&apos;t upload a new
                one. Select one of your existing CVs above.
                <FieldError message={errors.cv} />
              </div>
            ) : (
            <div>
              <label htmlFor="apply-cv" className="mb-2 block text-sm font-semibold text-slate-700">
                {resumes.length > 0 ? "Or upload a new CV" : "Upload your CV"}{" "}
                {!resumes.length && <span className="text-rose-600">*</span>}
              </label>

              <div className={`rounded-xl border border-dashed p-4 ${errors.cv ? "border-rose-300" : "border-slate-300"}`}>
                <Upload
                  size={22}
                  className="mb-3 text-indigo-600"
                />

                {values.file ? (
                  <div className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm">
                    <span className="truncate text-slate-700">{values.file.name}</span>
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => update("file", null)}
                      aria-label="Remove selected CV"
                      className="rounded p-1 text-slate-500 hover:text-rose-600"
                    >
                      <X size={15} />
                    </button>
                  </div>
                ) : (
                  <input
                    id="apply-cv"
                    type="file"
                    accept=".pdf,.docx"
                    disabled={disabled}
                    onChange={(event) => {
                      const selected = event.target.files?.[0] || null;
                      update("file", selected);
                      if (selected) update("resumeId", "");
                    }}
                    className="block w-full text-sm text-slate-600"
                  />
                )}

                <p className="mt-2 text-xs text-slate-500">
                  PDF or DOCX. Maximum 5MB.
                  {user
                    ? ` You can upload ${MAX_CVS - resumes.length} more (max ${MAX_CVS}).`
                    : ` Up to ${MAX_CVS} CVs per account.`}
                </p>
              </div>
              <FieldError message={errors.cv} />
            </div>
            )}

            <div>
              <label htmlFor="apply-cover" className="mb-2 block text-sm font-semibold text-slate-700">
                Cover letter (optional)
              </label>

              <textarea
                id="apply-cover"
                rows={5}
                value={values.coverLetter}
                maxLength={5000}
                disabled={disabled}
                onChange={(event) =>
                  update("coverLetter", event.target.value)
                }
                placeholder="Tell us why you are a good fit..."
                className={`resize-y ${inputClass(errors.coverLetter)}`}
              />
              <FieldError message={errors.coverLetter} />
            </div>

            <button
              type="submit"
              disabled={busy || !canApply}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-700 px-5 py-3 font-semibold text-white hover:bg-indigo-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy ? (
                <>
                  <Loader2 size={17} className="animate-spin" />
                  {busyLabel || "Submitting..."}
                </>
              ) : (
                <>
                  {user ? <Send size={17} /> : <LogIn size={17} />}
                  Submit Application
                </>
              )}
            </button>

            {!user && (
              <p className="flex items-start gap-2 text-xs text-slate-500">
                <CheckCircle2 size={15} className="mt-px shrink-0" />
                You&apos;ll be asked to sign in or create an account. Your details are kept, so you won&apos;t need to enter them again.
              </p>
            )}
          </form>
        )}
      </div>
    </div>
  );
}
