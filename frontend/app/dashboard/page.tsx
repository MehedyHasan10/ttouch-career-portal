"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  BriefcaseBusiness,
  CircleCheck,
  Clock3,
  Eye,
  FileText,
  GraduationCap,
  Mail,
  PencilLine,
  Phone,
  Sparkles,
  UserRound,
} from "lucide-react";
import { request, mediaUrl } from "@/lib/api";
import { statusTone } from "@/lib/statusColors";
import { MAX_CVS } from "@/lib/candidateFields";
import { parseSkills } from "@/components/SkillsInput";
import CvPreviewModal, { type PreviewableResume } from "@/components/CvPreviewModal";
import ApplicationList, {
  IN_PROGRESS_STATUSES,
  type CandidateApplication,
} from "@/components/candidate/ApplicationList";

type Profile = {
  id: string;
  name: string;
  email: string;
  phone?: string | null;
  headline?: string | null;
  skills?: string | null;
  lastDegree?: string | null;
  passingYear?: number | null;
  imageUrl?: string | null;
};

type Resume = PreviewableResume & {
  createdAt: string;
  isDefault: boolean;
};

type PoolMembership = {
  status?: string;
  joinedAt: string;
  syncedAt: string;
  department: { name: string } | null;
  resume: PreviewableResume | null;
};

const RECENT_COUNT = 3;

export default function Dashboard() {
  const [user, setUser] = useState<Profile | null>(null);
  const [applications, setApplications] = useState<CandidateApplication[]>([]);
  const [resumes, setResumes] = useState<Resume[]>([]);
  const [pool, setPool] = useState<PoolMembership | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<PreviewableResume | null>(null);
  const closePreview = useCallback(() => setPreview(null), []);

  useEffect(() => {
    let active = true;

    Promise.all([
      request<Profile>("/profile"),
      request<CandidateApplication[]>("/applications/mine"),
      request<Resume[]>("/resumes/mine"),
      request<PoolMembership | null>("/talent-pool/mine").catch(() => null),
    ])
      .then(([profile, apps, cvs, membership]) => {
        if (!active) return;
        setPool(membership);
        setUser(profile);
        setApplications(apps);
        setResumes(cvs);
      })
      .catch((err) => {
        if (active)
          setError(err instanceof Error ? err.message : "Unable to load your dashboard.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const skills = parseSkills(user?.skills);
  const inProgress = applications.filter((a) => IN_PROGRESS_STATUSES.includes(a.status)).length;
  const shortlisted = applications.filter((a) => a.status === "SHORTLISTED").length;

  const stats = [
    { label: "Total Applications", value: applications.length, icon: FileText, href: "/dashboard/applications" },
    { label: "In Progress", value: inProgress, icon: Clock3, href: "/dashboard/applications" },
    { label: "Shortlisted", value: shortlisted, icon: CircleCheck, href: "/dashboard/applications" },
    { label: "CVs Uploaded", value: `${resumes.length}/${MAX_CVS}`, icon: FileText, href: "/dashboard/cvs" },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <section className="rounded-3xl bg-slate-950 px-6 py-7 text-white md:px-8">
        <p className="text-xs font-bold uppercase tracking-widest text-primary-300">
          Candidate Workspace
        </p>
        <h1 className="mt-3 text-2xl font-bold sm:text-3xl">
          {loading ? "Loading dashboard..." : user ? `Welcome back, ${user.name}` : "Candidate Dashboard"}
        </h1>
        <p className="mt-2 text-sm text-slate-300">
          Track your applications and explore new career opportunities.
        </p>
        <div className="mt-5 flex flex-wrap gap-3">
          <Link
            href="/jobs"
            className="inline-flex items-center gap-2 rounded-xl bg-primary-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-primary-700"
          >
            <BriefcaseBusiness size={17} />
            Browse Jobs
            <ArrowRight size={16} />
          </Link>
          <Link
            href="/dashboard/cvs"
            className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-5 py-2.5 text-sm font-semibold text-white hover:bg-white/20"
          >
            <FileText size={17} />
            Manage CVs
          </Link>
        </div>
      </section>

      {error && (
        <div className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map(({ label, value, icon: Icon, href }) => (
          <Link
            key={label}
            href={href}
            className="flex items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-primary-200 sm:p-5"
          >
            <div className="min-w-0">
              <p className="truncate text-xs text-slate-500 sm:text-sm">{label}</p>
              <p className="mt-1.5 text-2xl font-bold text-slate-900 sm:text-3xl">
                {loading ? "—" : value}
              </p>
            </div>
            <div className="hidden rounded-xl bg-primary-50 p-3 text-primary-700 sm:block">
              <Icon size={22} />
            </div>
          </Link>
        ))}
      </section>

      <section className="grid items-start gap-6 lg:grid-cols-[320px_minmax(0,1fr)]">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-start justify-between gap-3">
            <h2 className="text-lg font-bold text-slate-900">My Information</h2>
            <Link
              href="/profile"
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-primary-700 hover:bg-primary-50"
            >
              <PencilLine size={14} />
              Edit
            </Link>
          </div>

          {loading ? (
            <p className="py-10 text-center text-sm text-slate-500">Loading profile...</p>
          ) : user ? (
            <>
              <div className="mt-5 flex flex-col items-center text-center">
                <div className="flex h-24 w-24 items-center justify-center overflow-hidden rounded-full bg-slate-100 text-slate-400 ring-4 ring-primary-50">
                  {user.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={mediaUrl(user.imageUrl)} alt={user.name} className="h-full w-full object-cover" />
                  ) : (
                    <UserRound size={40} />
                  )}
                </div>
                <h3 className="mt-4 text-lg font-bold text-slate-900">{user.name}</h3>
                {user.headline && <p className="mt-1 text-sm text-slate-500">{user.headline}</p>}
              </div>

              <dl className="mt-6 space-y-3 border-t border-slate-100 pt-5 text-sm">
                <div className="flex items-center gap-3">
                  <Mail size={16} className="shrink-0 text-slate-400" />
                  <dt className="sr-only">Email</dt>
                  <dd className="min-w-0 truncate text-slate-700">{user.email}</dd>
                </div>
                <div className="flex items-center gap-3">
                  <Phone size={16} className="shrink-0 text-slate-400" />
                  <dt className="sr-only">Phone</dt>
                  <dd className={user.phone ? "text-slate-700" : "text-slate-400"}>
                    {user.phone || "Phone not added"}
                  </dd>
                </div>
                <div className="flex items-center gap-3">
                  <GraduationCap size={16} className="shrink-0 text-slate-400" />
                  <dt className="sr-only">Education</dt>
                  <dd className={user.lastDegree ? "text-slate-700" : "text-slate-400"}>
                    {user.lastDegree
                      ? [user.lastDegree, user.passingYear].filter(Boolean).join(" · ")
                      : "Education not added"}
                  </dd>
                </div>
              </dl>

              <div className="mt-5 border-t border-slate-100 pt-5">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Skills</p>
                {skills.length ? (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {skills.map((skill) => (
                      <span
                        key={skill}
                        className="rounded-lg bg-primary-50 px-2.5 py-1 text-xs font-semibold text-primary-700"
                      >
                        {skill}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="mt-2 text-sm text-slate-400">No skills added yet</p>
                )}
              </div>
            </>
          ) : null}
        </div>

        <div className="space-y-6">
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-6 py-4">
              <h2 className="text-lg font-bold text-slate-900">Recent Applications</h2>
              {applications.length > RECENT_COUNT && (
                <Link href="/dashboard/applications" className="text-xs font-semibold text-primary-700 hover:underline">
                  View all ({applications.length})
                </Link>
              )}
            </div>
            {loading ? (
              <div className="p-10 text-center text-sm text-slate-500">Loading applications...</div>
            ) : (
              <ApplicationList applications={applications.slice(0, RECENT_COUNT)} onPreview={setPreview} />
            )}
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-6 py-4">
              <h2 className="text-lg font-bold text-slate-900">
                My CVs <span className="text-sm font-medium text-slate-500">({resumes.length}/{MAX_CVS})</span>
              </h2>
              <Link href="/dashboard/cvs" className="text-xs font-semibold text-primary-700 hover:underline">
                Manage CVs
              </Link>
            </div>
            {loading ? (
              <div className="p-10 text-center text-sm text-slate-500">Loading CVs...</div>
            ) : resumes.length === 0 ? (
              <div className="px-6 py-10 text-center text-sm text-slate-500">
                You haven&apos;t uploaded a CV yet.{" "}
                <Link href="/dashboard/cvs" className="font-semibold text-primary-700 hover:underline">
                  Upload one
                </Link>
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {resumes.map((resume) => (
                  <li key={resume.id} className="flex items-center justify-between gap-3 px-6 py-3">
                    <div className="flex min-w-0 items-center gap-2">
                      <FileText size={17} className="shrink-0 text-primary-600" />
                      <span className="truncate text-sm font-medium text-slate-800">{resume.originalName}</span>
                      {resume.isDefault && (
                        <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                          Default
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setPreview(resume)}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-primary-700 hover:bg-primary-50"
                    >
                      <Eye size={14} /> Preview
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between gap-3">
              <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
                <Sparkles size={18} className="text-primary-600" />
                Talent Pool
                {pool?.status && (
                  <span className={`whitespace-nowrap rounded-full px-3 py-1 text-xs font-bold ring-1 ring-inset ${statusTone(pool.status).badge}`}>
                    {pool.status.replaceAll("_", " ")}
                  </span>
                )}
              </h2>
              <Link href="/talent-pool" className="text-xs font-semibold text-primary-700 hover:underline">
                {pool ? "Update details" : "Join now"}
              </Link>
            </div>
            {loading ? (
              <p className="py-6 text-center text-sm text-slate-500">Loading...</p>
            ) : pool ? (
              <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
                <div>
                  <dt className="text-xs text-slate-500">Department</dt>
                  <dd className="mt-0.5 font-medium text-slate-800">{pool.department?.name || "Not selected"}</dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-xs text-slate-500">CV shared</dt>
                  <dd className="mt-0.5">
                    {pool.resume ? (
                      <button
                        type="button"
                        onClick={() => setPreview(pool.resume!)}
                        className="inline-flex max-w-full items-center gap-1 font-medium text-primary-700 hover:underline"
                      >
                        <Eye size={13} className="shrink-0" />
                        <span className="truncate">{pool.resume.originalName}</span>
                      </button>
                    ) : (
                      "—"
                    )}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Joined</dt>
                  <dd className="mt-0.5 font-medium text-slate-800">
                    {new Date(pool.joinedAt).toLocaleDateString("en-GB")}
                  </dd>
                </div>
              </dl>
            ) : (
              <p className="mt-3 text-sm text-slate-500">
                Not seeing the right opening? Join our talent pool and we&apos;ll consider you for
                future roles in your preferred department.
              </p>
            )}
          </div>
        </div>
      </section>

      {preview && <CvPreviewModal resume={preview} onClose={closePreview} />}
    </div>
  );
}
