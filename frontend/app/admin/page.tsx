"use client";

import { useMemo, type ReactNode } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BriefcaseBusiness,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  FileText,
  RefreshCw,
  TrendingUp,
  UserRoundCheck,
  UsersRound,
  type LucideIcon,
} from "lucide-react";

import { patch } from "@/lib/api";
import { useAdminData } from "@/components/admin/useAdminData";
import { useAction } from "@/components/admin/useAction";
import AdminGate from "@/components/admin/AdminGate";
import ApplicationsTable from "@/components/admin/ApplicationsTable";

type Application = {
  id: string;
  status?: string;
  createdAt?: string;
  user?: { name?: string; email?: string };
  job?: { title?: string };
};

type Job = {
  id: string;
  status?: string;
};

type Metric = {
  label: string;
  value: number;
  href: string;
  icon: LucideIcon;
  note: string;
  accent: string;
  iconBg: string;
};

const PIPELINE = [
  { status: "APPLIED", label: "Applied", color: "bg-slate-400" },
  { status: "SHORTLISTED", label: "Shortlisted", color: "bg-indigo-500" },
  { status: "EXAM_INVITED", label: "Exam invited", color: "bg-violet-500" },
  { status: "EXAM_COMPLETED", label: "Exam completed", color: "bg-sky-500" },
  { status: "INTERVIEW", label: "Interview", color: "bg-amber-500" },
  { status: "HIRED", label: "Hired", color: "bg-emerald-500" },
  { status: "REJECTED", label: "Rejected", color: "bg-rose-400" },
] as const;

function MetricCard({ metric }: { metric: Metric }) {
  const Icon = metric.icon;

  return (
    <Link
      href={metric.href}
      className="group rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm transition duration-200 hover:-translate-y-0.5 hover:border-indigo-200 hover:shadow-lg hover:shadow-slate-900/5 sm:p-6"
    >
      <div className="flex items-start justify-between gap-3">
        <span className="text-sm font-medium text-slate-500">{metric.label}</span>
        <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${metric.iconBg}`}>
          <Icon className={`h-5 w-5 ${metric.accent}`} strokeWidth={1.9} />
        </span>
      </div>
      <div className="mt-4 text-4xl font-bold tracking-tight text-slate-900">
        {metric.value.toLocaleString()}
      </div>
      <div className="mt-3 flex items-center justify-between gap-2">
        <span className="text-xs text-slate-500">{metric.note}</span>
        <ArrowRight className="h-4 w-4 text-slate-400 transition group-hover:translate-x-1 group-hover:text-indigo-600" />
      </div>
    </Link>
  );
}

function SectionHeading({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow: string;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 px-5 py-5 sm:px-6">
      <div>
        <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-indigo-600">
          {eyebrow}
        </p>
        <h2 className="mt-1 text-lg font-bold tracking-tight text-slate-900">{title}</h2>
        <p className="mt-1 text-sm text-slate-500">{description}</p>
      </div>
      {action}
    </div>
  );
}

export default function Page() {
  const { data, user, loading, refresh } = useAdminData([
    "applications",
    "jobs",
    "pool",
    "attempts",
  ]);
  const action = useAction(refresh);

  const applications = (data.applications ?? []) as Application[];
  const jobs = (data.jobs ?? []) as Job[];
  const talentCount = data.pool?.length ?? 0;
  const attemptCount = data.attempts?.length ?? 0;

  const openJobs = jobs.filter((job) => job.status === "PUBLISHED").length;
  const shortlisted = applications.filter((app) => app.status === "SHORTLISTED").length;
  const hired = applications.filter((app) => app.status === "HIRED").length;
  const interviewCount = applications.filter((app) => app.status === "INTERVIEW").length;

  const metrics: Metric[] = [
    {
      label: "Total applications",
      value: applications.length,
      href: "/admin/applications",
      icon: UsersRound,
      note: "Candidate submissions",
      accent: "text-indigo-700",
      iconBg: "bg-indigo-50",
    },
    {
      label: "Active job openings",
      value: openJobs,
      href: "/admin/jobs",
      icon: BriefcaseBusiness,
      note: "Published positions",
      accent: "text-blue-700",
      iconBg: "bg-blue-50",
    },
    {
      label: "Talent pool",
      value: talentCount,
      href: "/admin/talent-pool",
      icon: UserRoundCheck,
      note: "Saved candidate profiles",
      accent: "text-emerald-700",
      iconBg: "bg-emerald-50",
    },
    {
      label: "Exam submissions",
      value: attemptCount,
      href: "/admin/grading",
      icon: ClipboardList,
      note: "Assessment attempts",
      accent: "text-violet-700",
      iconBg: "bg-violet-50",
    },
  ];

  const recentApplications = useMemo(() => {
    return [...applications]
      .sort((a, b) => {
        const aTime = a.createdAt ? Date.parse(a.createdAt) : 0;
        const bTime = b.createdAt ? Date.parse(b.createdAt) : 0;
        return (Number.isFinite(bTime) ? bTime : 0) - (Number.isFinite(aTime) ? aTime : 0);
      })
      .slice(0, 6);
  }, [data.applications]);

  const pipeline = PIPELINE.map((item) => ({
    ...item,
    count: applications.filter((app) => app.status === item.status).length,
  }));
  const maxPipelineCount = Math.max(1, ...pipeline.map((item) => item.count));

  return (
    <AdminGate loading={loading} user={user}>
      <div className="w-full space-y-7 pb-10">
        <section className="relative overflow-hidden rounded-[28px] bg-[#111D35] px-6 py-8 text-white shadow-xl shadow-slate-900/10 sm:px-9 sm:py-9">
          <div className="pointer-events-none absolute -right-24 -top-28 h-72 w-72 rounded-full bg-indigo-500/20 blur-3xl" />
          <div className="pointer-events-none absolute bottom-0 right-1/4 h-40 w-40 rounded-full bg-sky-400/10 blur-3xl" />
          <div className="relative flex flex-wrap items-center justify-between gap-6">
            <div className="max-w-2xl">
              <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-indigo-100">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                TTouch Recruitment Command Center
              </div>
              <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
                Dashboard Overview
              </h1>
              <p className="mt-3 max-w-xl text-sm leading-6 text-slate-300 sm:text-base">
                Monitor your hiring pipeline, manage open positions, and keep recruitment moving forward.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => void refresh()}
                className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-3 text-sm font-semibold text-white transition hover:bg-white/20"
              >
                <RefreshCw className="h-4 w-4" />
                Refresh
              </button>
              <Link
                href="/admin/jobs"
                className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-bold text-slate-900 shadow-sm transition hover:bg-indigo-50"
              >
                <BriefcaseBusiness className="h-4 w-4" />
                Manage jobs
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </section>

        <section aria-label="Recruitment metrics" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {metrics.map((metric) => (
            <MetricCard key={metric.label} metric={metric} />
          ))}
        </section>

        <section className="grid gap-5 xl:grid-cols-[minmax(0,1.65fr)_minmax(320px,1fr)]">
          <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
            <SectionHeading
              eyebrow="Recruitment analytics"
              title="Hiring pipeline"
              description="Current applications by recruitment stage"
              action={
                <Link href="/admin/applications" className="inline-flex items-center gap-1 text-sm font-semibold text-indigo-700 hover:text-indigo-900">
                  Applications <ArrowRight className="h-4 w-4" />
                </Link>
              }
            />
            <div className="space-y-4 px-5 py-6 sm:px-6">
              {pipeline.map((stage) => (
                <div key={stage.status} className="grid grid-cols-[110px_minmax(0,1fr)_30px] items-center gap-3 sm:grid-cols-[130px_minmax(0,1fr)_40px]">
                  <span className="text-xs font-medium text-slate-600 sm:text-sm">{stage.label}</span>
                  <div className="h-2.5 overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={`h-full rounded-full ${stage.color} transition-all`}
                      style={{ width: `${(stage.count / maxPipelineCount) * 100}%` }}
                    />
                  </div>
                  <span className="text-right text-sm font-bold tabular-nums text-slate-800">{stage.count}</span>
                </div>
              ))}
              <p className="border-t border-slate-100 pt-4 text-xs text-slate-400">
                Counts reflect current application statuses, not historical stage transitions.
              </p>
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
            <SectionHeading
              eyebrow="At a glance"
              title="Recruitment snapshot"
              description="Key stages requiring attention"
            />
            <div className="space-y-3 p-5 sm:p-6">
              <Link href="/admin/applications" className="flex items-center gap-4 rounded-xl border border-slate-100 bg-slate-50/70 p-4 transition hover:bg-indigo-50/60">
                <span className="rounded-xl bg-indigo-100 p-3 text-indigo-700"><TrendingUp className="h-5 w-5" /></span>
                <div className="min-w-0 flex-1"><p className="text-sm font-semibold text-slate-800">Shortlisted candidates</p><p className="mt-0.5 text-xs text-slate-500">Ready for next-stage review</p></div>
                <strong className="text-2xl text-slate-900">{shortlisted}</strong>
              </Link>
              <Link href="/admin/interviews" className="flex items-center gap-4 rounded-xl border border-slate-100 bg-slate-50/70 p-4 transition hover:bg-indigo-50/60">
                <span className="rounded-xl bg-amber-100 p-3 text-amber-700"><CalendarClock className="h-5 w-5" /></span>
                <div className="min-w-0 flex-1"><p className="text-sm font-semibold text-slate-800">Interview stage</p><p className="mt-0.5 text-xs text-slate-500">Applications currently in interview</p></div>
                <strong className="text-2xl text-slate-900">{interviewCount}</strong>
              </Link>
              <Link href="/admin/applications" className="flex items-center gap-4 rounded-xl border border-slate-100 bg-slate-50/70 p-4 transition hover:bg-indigo-50/60">
                <span className="rounded-xl bg-emerald-100 p-3 text-emerald-700"><CheckCircle2 className="h-5 w-5" /></span>
                <div className="min-w-0 flex-1"><p className="text-sm font-semibold text-slate-800">Hired candidates</p><p className="mt-0.5 text-xs text-slate-500">Completed recruitment outcomes</p></div>
                <strong className="text-2xl text-slate-900">{hired}</strong>
              </Link>
            </div>
          </div>
        </section>

        <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
          <SectionHeading
            eyebrow="Candidate management"
            title="Recent applications"
            description="Latest candidates in your recruitment pipeline"
            action={
              <Link href="/admin/applications" className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 transition hover:border-indigo-200 hover:text-indigo-700">
                <FileText className="h-4 w-4" />
                View all
                <ArrowRight className="h-4 w-4" />
              </Link>
            }
          />
          <div className="overflow-x-auto p-4 sm:p-6">
            <ApplicationsTable
              apps={recentApplications}
              onChange={(id, status) =>
                void action(
                  () => patch(`/admin/applications/${id}`, { status }),
                  "Application updated"
                )
              }
            />
          </div>
        </section>
      </div>
    </AdminGate>
  );
}
