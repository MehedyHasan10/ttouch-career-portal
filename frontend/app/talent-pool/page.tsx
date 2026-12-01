"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import {
  ArrowRight,
  BriefcaseBusiness,
  Building2,
  CheckCircle2,
  FileText,
  Loader2,
  LogIn,
  PencilLine,
  Send,
  ShieldCheck,
  Upload,
  UserRound,
  X,
} from "lucide-react";
import { ApiError, post, request, mediaUrl } from "@/lib/api";
import { statusTone } from "@/lib/statusColors";
import {
  MAX_CVS,
  PASSING_YEARS,
  validateCandidateFields,
  type CandidateFormErrors,
  type CandidateFormValues,
} from "@/lib/candidateFields";
import {
  TALENT_POOL_DRAFT,
  clearPendingApplication,
  loadPendingApplication,
  savePendingApplication,
} from "@/lib/pendingApplication";
import SkillsInput, { parseSkills } from "@/components/SkillsInput";
import DegreeSelect from "@/components/DegreeSelect";

type SessionUser = { id: string; name: string; email: string; role: string; imageUrl?: string | null };
type Department = { id: string; name: string };
type Resume = { id: string; originalName: string; isDefault?: boolean };
type Profile = {
  phone?: string | null;
  skills?: string | null;
  lastDegree?: string | null;
  passingYear?: number | null;
};
type Membership = {
  id: string;
  joinedAt: string;
  syncedAt: string;
  departmentId: string | null;
  department: Department | null;
  resumeId: string | null;
  resume: Resume | null;
  skills: string[];
  lastDegree: string | null;
  passingYear: number | null;
  coverLetter: string | null;
  // Recruitment stage set by our team (same stages as applications).
  status?: string;
};

type FormValues = CandidateFormValues & { departmentId: string };
type Errors = CandidateFormErrors & { departmentId?: string };

const emptyValues: FormValues = {
  name: "",
  email: "",
  phone: "",
  skills: [],
  lastDegree: "",
  passingYear: "",
  coverLetter: "",
  resumeId: "",
  file: null,
  departmentId: "",
};

// Prevents a second auto-submit if the page remounts mid-submission.
let autoSubmitting = false;

function validate(values: FormValues, isGuest: boolean, canUpload: boolean, departments: Department[]): Errors {
  const errors: Errors = validateCandidateFields(values, { isGuest, canUpload });
  if (!departments.some((d) => d.id === values.departmentId))
    errors.departmentId = "Select the department you're interested in";
  return errors;
}

const inputClass = (error?: string) =>
  `w-full rounded-xl border bg-white px-3 py-3 text-sm outline-none focus:border-primary-400 disabled:bg-slate-50 ${
    error ? "border-rose-300" : "border-slate-200"
  }`;

function FieldError({ message }: { message?: string }) {
  return message ? <p className="mt-1.5 text-xs text-rose-600">{message}</p> : null;
}

function Label({ htmlFor, children, required }: { htmlFor?: string; children: string; required?: boolean }) {
  return (
    <label htmlFor={htmlFor} className="mb-2 block text-sm font-semibold text-slate-700">
      {children} {required && <span className="text-rose-600">*</span>}
    </label>
  );
}

export default function TalentPool() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<SessionUser | null>(null);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [resumes, setResumes] = useState<Resume[]>([]);
  const [membership, setMembership] = useState<Membership | null>(null);
  const [editing, setEditing] = useState(false);
  const [values, setValues] = useState<FormValues>(emptyValues);
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const [busyLabel, setBusyLabel] = useState("");
  const [notice, setNotice] = useState("");
  const autoSubmitStarted = useRef(false);

  const canUpload = resumes.length < MAX_CVS;
  const isStaff = Boolean(user && user.role !== "CANDIDATE");

  function update<K extends keyof FormValues>(key: K, value: FormValues[K]) {
    setValues((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => ({
      ...prev,
      [key]: undefined,
      ...(key === "file" || key === "resumeId" ? { cv: undefined } : {}),
    }));
  }

  useEffect(() => {
    let active = true;

    async function load() {
      const [deptList, me] = await Promise.all([
        request<Department[]>("/departments").catch(() => []),
        request<{ user: SessionUser }>("/auth/me").then((r) => r.user).catch(() => null),
      ]);

      let profile: Profile | null = null;
      let myResumes: Resume[] = [];
      let mine: Membership | null = null;

      if (me && me.role === "CANDIDATE") {
        [profile, myResumes, mine] = await Promise.all([
          request<Profile>("/profile").catch(() => null),
          request<Resume[]>("/resumes/mine").catch(() => []),
          request<Membership | null>("/talent-pool/mine").catch(() => null),
        ]);
      }

      const pending = await loadPendingApplication(TALENT_POOL_DRAFT);
      if (!active) return;

      const defaultCv = (myResumes.find((r) => r.isDefault) || myResumes[0])?.id || "";
      const next: FormValues = {
        ...emptyValues,
        name: me?.name || "",
        email: me?.email || "",
        phone: profile?.phone || "",
        // An existing submission is the best starting point for an update.
        skills: mine?.skills.length ? mine.skills : parseSkills(profile?.skills),
        lastDegree: mine?.lastDegree || profile?.lastDegree || "",
        passingYear: String(mine?.passingYear || profile?.passingYear || ""),
        coverLetter: mine?.coverLetter || "",
        departmentId: mine?.departmentId || "",
        resumeId: mine?.resumeId && myResumes.some((r) => r.id === mine!.resumeId) ? mine.resumeId : defaultCv,
      };

      if (pending) {
        if (!me) {
          next.name = pending.name;
          next.email = pending.email;
        }
        next.phone = pending.phone || next.phone;
        next.skills = pending.skills.length ? pending.skills : next.skills;
        next.lastDegree = pending.lastDegree || next.lastDegree;
        next.passingYear = pending.passingYear || next.passingYear;
        next.coverLetter = pending.coverLetter || next.coverLetter;
        if (deptList.some((d) => d.id === pending.departmentId)) next.departmentId = pending.departmentId!;
        if (pending.cv) {
          next.file = pending.cv;
          next.resumeId = "";
        }
      }

      let droppedFile = false;
      if (me && next.file && myResumes.length >= MAX_CVS) {
        next.file = null;
        next.resumeId = defaultCv;
        droppedFile = true;
      }

      setDepartments(deptList);
      setUser(me);
      setResumes(myResumes);
      setMembership(mine);
      setValues(next);
      setEditing(!mine || Boolean(pending));
      setLoading(false);

      if (!pending) return;
      if (!me) {
        setNotice("Your previously entered details have been restored.");
        return;
      }
      if (me.role !== "CANDIDATE") return;

      if (pending.email.trim().toLowerCase() !== me.email.toLowerCase()) {
        setNotice(
          `Your details were restored, but they were entered with ${pending.email}. Please review them and submit as ${me.email}.`,
        );
        return;
      }
      if (droppedFile) {
        setNotice(
          `Your details were restored. You already have ${MAX_CVS} CVs, so the attached file wasn't uploaded — please choose one of your CVs and submit.`,
        );
        return;
      }
      const validation = validate(next, false, myResumes.length < MAX_CVS, deptList);
      if (Object.keys(validation).length) {
        setErrors(validation);
        setNotice("Your details were restored. Please complete the highlighted fields to submit.");
        return;
      }

      if (autoSubmitStarted.current || autoSubmitting) return;
      autoSubmitStarted.current = true;
      autoSubmitting = true;
      try {
        await submitAuthenticated(next);
      } finally {
        autoSubmitting = false;
      }
    }

    void load();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function saveAndRedirectToLogin(form: FormValues) {
    const savedFile = await savePendingApplication({
      jobId: TALENT_POOL_DRAFT,
      name: form.name.trim(),
      email: form.email.trim().toLowerCase(),
      phone: form.phone.trim(),
      skills: form.skills,
      lastDegree: form.lastDegree.trim(),
      passingYear: form.passingYear,
      coverLetter: form.coverLetter,
      departmentId: form.departmentId,
      cv: form.file,
    });
    if (!savedFile)
      toast("Your browser couldn't keep the CV file — you'll need to attach it again after signing in.", {
        icon: "⚠️",
        duration: 6000,
      });
    toast.success("Sign in or create an account to finish joining the talent pool", { id: "pool-login" });
    router.push(`/login?next=${encodeURIComponent("/talent-pool")}&from=apply`);
  }

  async function submitAuthenticated(form: FormValues) {
    setBusy(true);
    try {
      let cv = form.resumeId;
      if (form.file) {
        setBusyLabel("Uploading CV...");
        const fd = new FormData();
        fd.append("cv", form.file);
        fd.append("consentTalentPool", "true");
        const uploaded = await request<Resume>("/resumes", { method: "POST", body: fd });
        cv = uploaded.id;
        setResumes((prev) => [...prev, uploaded]);
        setValues((prev) => ({ ...prev, file: null, resumeId: cv }));
      }

      setBusyLabel("Submitting...");
      const saved = await post<Membership>("/talent-pool", {
        departmentId: form.departmentId,
        resumeId: cv,
        phone: form.phone.trim(),
        skills: form.skills,
        lastDegree: form.lastDegree.trim(),
        passingYear: Number(form.passingYear),
        coverLetter: form.coverLetter.trim() || undefined,
      });

      await clearPendingApplication();
      const wasMember = Boolean(membership);
      setMembership(saved);
      setEditing(false);
      setNotice("");
      toast.success(wasMember ? "Talent pool details updated" : "You've joined our talent pool");
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) await saveAndRedirectToLogin(form);
      else toast.error(err instanceof Error ? err.message : "Unable to submit");
    } finally {
      setBusy(false);
      setBusyLabel("");
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;

    const validation = validate(values, !user, canUpload, departments);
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

  const disabled = busy;

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-12 sm:space-y-8">
      <section className="relative overflow-hidden rounded-3xl bg-slate-950 px-5 py-8 text-white sm:px-7 sm:py-10 md:px-10 md:py-14">
        <div className="pointer-events-none absolute -right-16 -top-20 h-72 w-72 rounded-full bg-primary-500/20 blur-3xl" />
        <div className="relative max-w-2xl">
          <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-4 py-2 text-xs font-semibold text-primary-200">
            <BriefcaseBusiness size={15} />
            TTouch Careers
          </div>
          <h1 className="text-3xl font-bold tracking-tight md:text-5xl">Join Our Talent Pool</h1>
          <p className="mt-5 text-sm leading-7 text-slate-300 md:text-base">
            Not seeing a suitable opening? Share your CV and the department you&apos;re interested
            in, and our recruitment team will consider you for future opportunities.
          </p>
          <Link
            href="/jobs"
            className="mt-7 inline-flex items-center gap-2 text-sm font-semibold text-primary-200 hover:text-white"
          >
            Explore current openings
            <ArrowRight size={17} />
          </Link>
        </div>
      </section>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6 md:p-8">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
              <Loader2 size={18} className="animate-spin" /> Loading...
            </div>
          ) : isStaff ? (
            <p className="text-sm text-slate-600">
              Talent pool submissions are for candidate accounts. Staff can review submissions in the{" "}
              <Link href="/admin/talent-pool" className="font-semibold text-primary-700 hover:underline">
                admin talent pool
              </Link>
              .
            </p>
          ) : membership && !editing ? (
            <div>
              <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                <CheckCircle2 size={22} className="shrink-0 text-emerald-600" />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-emerald-900">You&apos;re in our talent pool</p>
                  <p className="mt-1 text-sm text-emerald-700">
                    We&apos;ll consider you when a suitable opening comes up.
                  </p>
                </div>
                {membership.status && (
                  <span className={`whitespace-nowrap rounded-full px-3 py-1 text-xs font-bold ring-1 ring-inset ${statusTone(membership.status).badge}`}>
                    {membership.status.replaceAll("_", " ")}
                  </span>
                )}
              </div>

              <dl className="mt-6 grid gap-4 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">Department</dt>
                  <dd className="mt-1 font-medium text-slate-800">{membership.department?.name || "Not selected"}</dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">CV shared</dt>
                  <dd className="mt-1 truncate font-medium text-slate-800">{membership.resume?.originalName || "—"}</dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">Joined</dt>
                  <dd className="mt-1 text-slate-800">{new Date(membership.joinedAt).toLocaleDateString("en-GB")}</dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">Last updated</dt>
                  <dd className="mt-1 text-slate-800">{new Date(membership.syncedAt).toLocaleDateString("en-GB")}</dd>
                </div>
              </dl>

              <button
                type="button"
                onClick={() => setEditing(true)}
                className="mt-6 inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:border-primary-300 hover:text-primary-700"
              >
                <PencilLine size={16} /> Update my details
              </button>
            </div>
          ) : (
            <form onSubmit={submit} noValidate className="space-y-5">
              <div>
                <h2 className="text-xl font-bold text-slate-900">
                  {membership ? "Update your talent pool details" : "Submit your details"}
                </h2>
                <p className="mt-2 text-sm text-slate-500">
                  {user
                    ? "We've filled in what we know from your profile."
                    : "You'll sign in or create an account before submitting — your details are kept."}
                </p>
              </div>

              {notice && (
                <div className="rounded-xl border border-primary-200 bg-primary-50 p-4 text-sm text-primary-800">{notice}</div>
              )}

              {user ? (
                <div className="flex items-center gap-3 rounded-xl bg-slate-50 p-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-slate-200 text-slate-500">
                    {user.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={mediaUrl(user.imageUrl)} alt="" className="h-full w-full object-cover" />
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
                <div className="grid gap-5 sm:grid-cols-2">
                  <div>
                    <Label htmlFor="pool-name" required>Full name</Label>
                    <input id="pool-name" autoComplete="name" value={values.name} disabled={disabled}
                      onChange={(e) => update("name", e.target.value)} className={inputClass(errors.name)} />
                    <FieldError message={errors.name} />
                  </div>
                  <div>
                    <Label htmlFor="pool-email" required>Email address</Label>
                    <input id="pool-email" type="email" autoComplete="email" value={values.email} disabled={disabled}
                      onChange={(e) => update("email", e.target.value)} className={inputClass(errors.email)} />
                    <FieldError message={errors.email} />
                  </div>
                </div>
              )}

              <div className="grid gap-5 sm:grid-cols-2">
                <div>
                  <Label htmlFor="pool-phone" required>Phone number</Label>
                  <input id="pool-phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="+880 1XXX-XXXXXX"
                    value={values.phone} disabled={disabled}
                    onChange={(e) => update("phone", e.target.value)} className={inputClass(errors.phone)} />
                  <FieldError message={errors.phone} />
                </div>
                <div>
                  <Label htmlFor="pool-department" required>Interested department</Label>
                  <select id="pool-department" value={values.departmentId} disabled={disabled}
                    onChange={(e) => update("departmentId", e.target.value)} className={inputClass(errors.departmentId)}>
                    <option value="">Select department</option>
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>{d.name}</option>
                    ))}
                  </select>
                  {!departments.length && (
                    <p className="mt-1.5 text-xs text-amber-700">No departments are available yet.</p>
                  )}
                  <FieldError message={errors.departmentId} />
                </div>
              </div>

              <div>
                <Label htmlFor="pool-skills" required>Skills</Label>
                <SkillsInput id="pool-skills" value={values.skills} disabled={disabled}
                  onChange={(skills) => update("skills", skills)} error={errors.skills} />
                <FieldError message={errors.skills} />
              </div>

              <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_150px]">
                <div>
                  <Label htmlFor="pool-degree" required>Last educational degree</Label>
                  <DegreeSelect id="pool-degree" value={values.lastDegree} disabled={disabled}
                    onChange={(degree) => update("lastDegree", degree)} className={inputClass(errors.lastDegree)} />
                  <FieldError message={errors.lastDegree} />
                </div>
                <div>
                  <Label htmlFor="pool-year" required>Passing year</Label>
                  <select id="pool-year" value={values.passingYear} disabled={disabled}
                    onChange={(e) => update("passingYear", e.target.value)} className={inputClass(errors.passingYear)}>
                    <option value="">Year</option>
                    {PASSING_YEARS.map((year) => (
                      <option key={year} value={year}>{year}</option>
                    ))}
                  </select>
                  <FieldError message={errors.passingYear} />
                </div>
              </div>

              {resumes.length > 0 && (
                <fieldset>
                  <legend className="mb-2 flex w-full items-center justify-between gap-2 text-sm font-semibold text-slate-700">
                    <span>Select a CV <span className="text-rose-600">*</span></span>
                    <span className="text-xs font-medium text-slate-500">{resumes.length}/{MAX_CVS} uploaded</span>
                  </legend>
                  <div className="space-y-2">
                    {resumes.map((resume) => {
                      const selected = !values.file && values.resumeId === resume.id;
                      return (
                        <label key={resume.id}
                          className={`flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-2.5 text-sm transition ${
                            selected ? "border-primary-400 bg-primary-50" : "border-slate-200 hover:border-primary-200"
                          }`}>
                          <input type="radio" name="pool-resume" checked={selected} disabled={disabled}
                            onChange={() => { update("resumeId", resume.id); update("file", null); }}
                            className="accent-primary-700" />
                          <span className="min-w-0 flex-1 truncate text-slate-800">{resume.originalName}</span>
                          {resume.isDefault && (
                            <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">Default</span>
                          )}
                        </label>
                      );
                    })}
                  </div>
                </fieldset>
              )}

              {canUpload ? (
                <div>
                  <Label htmlFor="pool-cv" required={!resumes.length}>
                    {resumes.length ? "Or upload a new CV" : "Upload your CV"}
                  </Label>
                  <div className={`rounded-xl border border-dashed p-4 ${errors.cv ? "border-rose-300" : "border-slate-300"}`}>
                    <Upload size={22} className="mb-3 text-primary-600" />
                    {values.file ? (
                      <div className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm">
                        <span className="flex min-w-0 items-center gap-2 text-slate-700">
                          <FileText size={16} className="shrink-0 text-primary-600" />
                          <span className="truncate">{values.file.name}</span>
                        </span>
                        <button type="button" disabled={disabled} onClick={() => update("file", null)}
                          aria-label="Remove selected CV" className="rounded p-1 text-slate-500 hover:text-rose-600">
                          <X size={15} />
                        </button>
                      </div>
                    ) : (
                      <input id="pool-cv" type="file" accept=".pdf,.docx" disabled={disabled}
                        onChange={(e) => {
                          const selected = e.target.files?.[0] || null;
                          update("file", selected);
                          if (selected) update("resumeId", "");
                        }}
                        className="block w-full text-sm text-slate-600" />
                    )}
                    <p className="mt-2 text-xs text-slate-500">
                      PDF or DOCX. Maximum 5MB.
                      {user ? ` You can upload ${MAX_CVS - resumes.length} more.` : ` Up to ${MAX_CVS} CVs per account.`}
                    </p>
                  </div>
                  <FieldError message={errors.cv} />
                </div>
              ) : (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                  You&apos;ve reached the limit of {MAX_CVS} CVs. Select one of your existing CVs above.
                  <FieldError message={errors.cv} />
                </div>
              )}

              <div>
                <Label htmlFor="pool-cover">Cover letter (optional)</Label>
                <textarea id="pool-cover" rows={5} maxLength={5000} value={values.coverLetter} disabled={disabled}
                  onChange={(e) => update("coverLetter", e.target.value)}
                  placeholder="Tell us about the kind of role you're looking for..."
                  className={`resize-y ${inputClass(errors.coverLetter)}`} />
                <FieldError message={errors.coverLetter} />
              </div>

              <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
                {membership ? (
                  <button type="button" onClick={() => setEditing(false)} disabled={disabled}
                    className="rounded-xl border border-slate-200 px-5 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50">
                    Cancel
                  </button>
                ) : (
                  <p className="flex items-start gap-2 text-xs text-slate-500">
                    <ShieldCheck size={15} className="mt-px shrink-0" />
                    By submitting, you agree to be considered for future openings.
                  </p>
                )}
                <button type="submit" disabled={disabled}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary-700 px-6 py-3 text-sm font-semibold text-white hover:bg-primary-800 disabled:cursor-not-allowed disabled:opacity-50">
                  {busy ? (
                    <><Loader2 size={17} className="animate-spin" /> {busyLabel || "Submitting..."}</>
                  ) : (
                    <>{user ? <Send size={17} /> : <LogIn size={17} />} {membership ? "Save changes" : "Join Talent Pool"}</>
                  )}
                </button>
              </div>
            </form>
          )}
        </section>

        <aside className="space-y-5">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h3 className="text-base font-bold text-slate-900">Why join our talent pool?</h3>
            <div className="mt-5 space-y-5">
              {[
                { icon: BriefcaseBusiness, title: "Future opportunities", text: "Be considered when suitable positions become available." },
                { icon: Building2, title: "Choose your department", text: "Tell us which team you'd most like to join." },
                { icon: ShieldCheck, title: "Consent-based", text: "Only candidates who submit here are added to the talent pool." },
              ].map(({ icon: Icon, title, text }) => (
                <div key={title} className="flex items-start gap-3">
                  <Icon size={19} className="shrink-0 text-primary-700" />
                  <div>
                    <p className="text-sm font-semibold text-slate-800">{title}</p>
                    <p className="mt-1 text-xs leading-5 text-slate-500">{text}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl bg-slate-950 p-6 text-white">
            <h3 className="font-bold">Already found a suitable role?</h3>
            <p className="mt-3 text-sm leading-6 text-slate-300">Apply directly to an open position with your CV.</p>
            <Link href="/jobs" className="mt-5 inline-flex items-center gap-2 text-sm font-semibold text-primary-300 hover:text-white">
              Browse Jobs
              <ArrowRight size={16} />
            </Link>
          </div>
        </aside>
      </div>
    </div>
  );
}
