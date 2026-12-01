"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, BookOpenCheck, CalendarDays, CheckCircle2, Clock3, Hourglass, Loader2, PlayCircle, Timer, XCircle } from "lucide-react";
import { request } from "@/lib/api";
import PageHeader from "@/components/candidate/PageHeader";

type ExamState = "NOT_STARTED" | "SCHEDULED" | "AWAITING_EMAIL" | "EXPIRED" | "IN_PROGRESS" | "SUBMITTED" | "RESULT";

type MyExam = {
  id: string;
  title: string;
  durationMinutes: number;
  examDate: string | null;
  entryClosesAt: string | null;
  totalMarks: number;
  state: ExamState;
  expiresAt: string;
  deadline: string | null;
  invitedAt: string;
  submittedAt: string | null;
  source: { type: "APPLICATION" | "TALENT_POOL"; label: string | null } | null;
  result: { score: number; totalMarks: number; passMark: number; passed: boolean } | null;
};

const STATES: Record<ExamState, { label: string; tone: string }> = {
  NOT_STARTED: { label: "Not started", tone: "bg-sky-50 text-sky-700 ring-sky-200" },
  SCHEDULED: { label: "Scheduled", tone: "bg-primary-50 text-primary-700 ring-primary-200" },
  AWAITING_EMAIL: { label: "Invitation email on its way", tone: "bg-slate-100 text-slate-600 ring-slate-200" },
  IN_PROGRESS: { label: "In progress", tone: "bg-amber-50 text-amber-700 ring-amber-200" },
  SUBMITTED: { label: "Submitted · awaiting result", tone: "bg-violet-50 text-violet-700 ring-violet-200" },
  RESULT: { label: "Result published", tone: "bg-emerald-50 text-emerald-700 ring-emerald-200" },
  EXPIRED: { label: "Link expired", tone: "bg-slate-100 text-slate-600 ring-slate-200" },
};

const when = (value: string) =>
  new Date(value).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
/** "2d 3h", "3h 15m", "15m 20s". */
function untilText(ms: number) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const d = Math.floor(total / 86400);
  const h = Math.floor((total % 86400) / 3600);
  const m = Math.floor((total % 3600) / 60);
  if (d) return `${d}d ${h}h`;
  if (h) return `${h}h ${m}m`;
  return `${m}m ${total % 60}s`;
}

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

export default function MyExams() {
  const [exams, setExams] = useState<MyExam[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  // Re-render each second while an exam is waiting to open.
  const [now, setNow] = useState(() => Date.now());

  const waiting = exams.some((e) => e.state === "SCHEDULED");
  useEffect(() => {
    if (!waiting) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [waiting]);

  useEffect(() => {
    request<MyExam[]>("/exams/mine")
      .then(setExams)
      .catch((err) => setError(err instanceof Error ? err.message : "Unable to load your exams"))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Exams"
        description="Online exams you've been invited to. Start them here or from the link in your invitation email — you need to be signed in to this account."
      />

      {loading ? (
        <p className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white p-10 text-sm text-slate-500">
          <Loader2 size={16} className="animate-spin" /> Loading your exams…
        </p>
      ) : error ? (
        <p className="flex items-center gap-2 rounded-2xl bg-rose-50 p-4 text-sm text-rose-700">
          <AlertCircle size={16} /> {error}
        </p>
      ) : !exams.length ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-white px-6 py-14 text-center">
          <BookOpenCheck size={32} className="mx-auto text-slate-300" />
          <p className="mt-3 font-semibold text-slate-900">No exams yet</p>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
            When our recruitment team invites you to an online exam, it appears here and in your email.
          </p>
        </div>
      ) : (
        <ul className="space-y-4">
          {exams.map((listed) => {
            let exam = listed;
            // A scheduled exam becomes startable when its time comes (the server checks too).
            const msToOpen = exam.state === "SCHEDULED" && exam.examDate ? new Date(exam.examDate).getTime() - now : 0;
            if (exam.state === "SCHEDULED" && msToOpen <= 0) exam = { ...exam, state: "NOT_STARTED" };
            const state = STATES[exam.state];
            const open = exam.state === "NOT_STARTED" || exam.state === "IN_PROGRESS";
            return (
              <li key={exam.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="text-lg font-bold text-slate-900">{exam.title}</h2>
                    <p className="mt-0.5 text-sm text-slate-500">
                      {exam.source?.type === "APPLICATION"
                        ? `For your application: ${exam.source.label}`
                        : exam.source?.type === "TALENT_POOL"
                          ? `Talent pool${exam.source.label ? ` · ${exam.source.label}` : ""}`
                          : "Online exam"}{" "}
                      · Invited {when(exam.invitedAt)}
                    </p>
                  </div>
                  <span className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-bold ring-1 ring-inset ${state.tone}`}>{state.label}</span>
                </div>

                <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
                  <div className="flex items-center gap-2 text-slate-600">
                    <Clock3 size={16} className="shrink-0 text-slate-400" />
                    <span>
                      <dt className="sr-only">Duration</dt>
                      <dd>{exam.durationMinutes} minutes · {exam.totalMarks} marks</dd>
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-slate-600">
                    <CalendarDays size={16} className="shrink-0 text-slate-400" />
                    <span>
                      <dt className="sr-only">Exam date</dt>
                      <dd>{exam.examDate ? `Starts ${when(exam.examDate)}` : "Start any time"}</dd>
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-slate-600">
                    {exam.state === "IN_PROGRESS" ? <Timer size={16} className="shrink-0 text-amber-500" /> : <Hourglass size={16} className="shrink-0 text-slate-400" />}
                    <span>
                      <dt className="sr-only">Deadline</dt>
                      <dd>
                        {exam.state === "SCHEDULED" && exam.examDate && <>Opens {when(exam.examDate)}</>}
                        {(exam.state === "NOT_STARTED" || exam.state === "AWAITING_EMAIL") && (
                          <>{exam.entryClosesAt ? "Start by" : "Open until"} {when(exam.expiresAt)}</>
                        )}
                        {exam.state === "IN_PROGRESS" && exam.deadline && <>Finish by {when(exam.deadline)}</>}
                        {(exam.state === "SUBMITTED" || exam.state === "RESULT") && exam.submittedAt && <>Submitted {when(exam.submittedAt)}</>}
                        {exam.state === "EXPIRED" && <>Expired {when(exam.expiresAt)}</>}
                      </dd>
                    </span>
                  </div>
                </dl>

                {(open || exam.result || exam.state !== "NOT_STARTED") && (
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                    {exam.result ? (
                      <p className="flex items-center gap-2 text-sm">
                        {exam.result.passed ? <CheckCircle2 size={18} className="text-emerald-600" /> : <XCircle size={18} className="text-rose-600" />}
                        <span className="text-xl font-bold tabular-nums text-slate-900">
                          {fmt(exam.result.score)} / {exam.result.totalMarks}
                        </span>
                        <span className={`font-semibold ${exam.result.passed ? "text-emerald-700" : "text-rose-700"}`}>
                          {exam.result.passed ? "Passed" : "Not passed"}
                        </span>
                        <span className="text-slate-400">(pass mark {exam.result.passMark})</span>
                      </p>
                    ) : exam.state === "SUBMITTED" ? (
                      <p className="text-sm text-slate-500">Your answers are being reviewed. You&apos;ll be notified when the result is published.</p>
                    ) : exam.state === "AWAITING_EMAIL" ? (
                      <p className="text-sm text-slate-500">
                        Your invitation email hasn&apos;t been sent yet. You can start the exam once it arrives in your inbox.
                      </p>
                    ) : exam.state === "SCHEDULED" ? (
                      <p className="text-sm text-slate-500">
                        This exam opens in <strong className="font-mono tabular-nums text-slate-900">{untilText(msToOpen)}</strong>
                        {exam.entryClosesAt && <> · start by {when(exam.entryClosesAt)}</>}. The Start button appears here when it opens.
                      </p>
                    ) : exam.state === "EXPIRED" ? (
                      <p className="text-sm text-slate-500">This invitation expired before the exam was started. Contact the recruitment team if you need a new link.</p>
                    ) : (
                      <p className="text-sm text-slate-500">
                        {exam.state === "IN_PROGRESS"
                          ? "Your exam is running — continue where you left off."
                          : "Once you start, the timer runs until the end, even if you close the page."}
                      </p>
                    )}
                    {open && (
                      <Link
                        href={`/exam/${exam.id}`}
                        className="inline-flex items-center gap-2 rounded-xl bg-primary-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-primary-700"
                      >
                        <PlayCircle size={17} /> {exam.state === "IN_PROGRESS" ? "Resume exam" : "Start exam"}
                      </Link>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
