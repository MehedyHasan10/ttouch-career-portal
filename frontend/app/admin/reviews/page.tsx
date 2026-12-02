"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import toast from "react-hot-toast";
import {
  AlertTriangle,
  Bot,
  CheckCheck,
  CheckCircle2,
  CircleSlash,
  Eye,
  Loader2,
  RefreshCw,
  Save,
  Send,
  ShieldAlert,
  Sparkles,
  XCircle,
} from "lucide-react";
import { patch, post, request } from "@/lib/api";
import { sanitizeHtml } from "@/lib/sanitizeHtml";
import { useDialog } from "@/lib/dialog";
import { useAdminData } from "@/components/admin/useAdminData";
import AdminGate from "@/components/admin/AdminGate";
import Modal from "@/components/admin/Modal";
import Pagination from "@/components/admin/Pagination";
import ViolationReportModal from "@/components/admin/ViolationReportModal";
import ViolationBadge from "@/components/admin/ViolationBadge";
import { useDebouncedValue, usePagedList } from "@/components/admin/usePagedList";
import { input, label, secondary } from "@/components/admin/ui";

type AiStatus = "PENDING" | "PROCESSING" | "COMPLETED" | "FAILED" | "SKIPPED";

type ReviewAnswer = {
  id: string;
  selectedOption: number | null;
  textAnswer: string | null;
  awardedMarks: number | null;
  feedback: string | null;
  aiStatus: AiStatus | null;
  aiSuggestedMarks: number | null;
  aiFeedback: string | null;
  aiCorrectPoints: string[] | null;
  aiMissingPoints: string[] | null;
  aiConfidence: string | null;
  aiLanguage: string | null;
  aiFlags: string[] | null;
  aiModel: string | null;
  aiEvaluatedAt: string | null;
  aiError: string | null;
  marksSource: "AI" | "MANUAL" | "AUTO" | null;
  reviewedAt: string | null;
  reviewedBy: { id: string; name: string } | null;
  question: {
    id: string;
    prompt: string;
    type: "MCQ" | "DESCRIPTIVE";
    options: string[] | null;
    correctOption: number | null;
    marks: number;
  };
};

type ReviewAttempt = {
  id: string;
  status: "SUBMITTED" | "REVIEWED";
  score: number | null;
  submittedAt: string | null;
  violationCount?: number;
  autoSubmitted?: boolean;
  submitReason?: string | null;
  user: { name: string; email: string };
  exam: { id: string; title: string; passMark: number; questions: { id: string; type: "MCQ" | "DESCRIPTIVE"; marks: number }[] };
  // Where the candidate was invited from.
  application?: { job: { title: string } } | null;
  talentPoolMember?: { department: { name: string } | null } | null;
  answers: ReviewAnswer[];
};

type AiState = { available: boolean; reason: string | null; autoEvaluate: boolean; provider: string; model: string };

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
const busy = (a: ReviewAnswer) => a.aiStatus === "PENDING" || a.aiStatus === "PROCESSING";
const errorText = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong");
const sentence = (text: string) => (/[.!?)]$/.test(text.trim()) ? text : `${text}.`);

const LANGUAGES: Record<string, string> = { en: "English", bn: "Bangla", mixed: "English + Bangla", other: "Other language" };
const SOURCES: Record<string, string> = { AI: "AI suggestion approved", MANUAL: "Set by reviewer", AUTO: "Automatic (no answer)" };

/** A row of the review table (light list: no answers). */
type Row = {
  id: string;
  status: "SUBMITTED" | "REVIEWED";
  score: number | null;
  submittedAt: string | null;
  violationCount: number;
  autoSubmitted: boolean;
  submitReason: string | null;
  user: { name: string; email: string };
  exam: { id: string; title: string; passMark: number; questions: { type: string; marks: number }[] };
  // Written answers still waiting for final marks.
  _count: { answers: number };
  ai?: { written: number; evaluated: number; inProgress: number; failed: number; noAnswer: number; notEvaluated: number };
};

type Counts = { counts: { SUBMITTED: number; REVIEWED: number } };

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** The written answers' AI progress for one row. */
function AiProgress({ ai }: { ai: Row["ai"] }) {
  if (!ai || !ai.written) return <span className="text-xs text-slate-400">No written answers</span>;
  const answered = ai.written - ai.noAnswer;
  return (
    <span className="flex flex-col gap-1 text-xs font-semibold">
      {ai.inProgress > 0 && (
        <span className="inline-flex items-center gap-1 text-sky-700">
          <Loader2 size={12} className="animate-spin" /> Evaluating {ai.inProgress}…
        </span>
      )}
      {answered > 0 && (
        <span className={`inline-flex items-center gap-1 ${ai.evaluated === answered ? "text-violet-700" : "text-slate-600"}`}>
          <Sparkles size={12} /> {ai.evaluated}/{answered} evaluated
        </span>
      )}
      {ai.failed > 0 && (
        <span className="inline-flex items-center gap-1 text-rose-700">
          <XCircle size={12} /> {ai.failed} failed
        </span>
      )}
      {ai.notEvaluated > 0 && <span className="text-slate-500">{ai.notEvaluated} not evaluated</span>}
      {answered === 0 && <span className="text-slate-500">Nothing answered</span>}
    </span>
  );
}

export default function Reviews() {
  const { user, loading } = useAdminData([]);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("ALL");
  const [examId, setExamId] = useState("");
  const [exams, setExams] = useState<{ id: string; title: string }[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [reportId, setReportId] = useState<string | null>(null);
  const [ai, setAi] = useState<AiState | null>(null);
  const debouncedSearch = useDebouncedValue(search, 300);
  const list = usePagedList<Row, Counts>("/admin/attempts", { view: "summary", search: debouncedSearch, status, examId });
  const isAdmin = user?.role === "ADMIN";
  const counts = list.response?.counts;

  useEffect(() => {
    if (!user) return;
    request<AiState>("/admin/ai/status").then(setAi).catch(() => setAi(null));
    request<{ id: string; title: string }[]>("/admin/exams")
      .then((all) => setExams(all.map(({ id, title }) => ({ id, title }))))
      .catch(() => setExams([]));
  }, [user]);

  // Keep AI progress up to date while answers are being evaluated.
  const evaluating = list.items.some((r) => (r.ai?.inProgress ?? 0) > 0);
  const { refresh } = list;
  useEffect(() => {
    if (!evaluating || openId) return;
    const timer = window.setInterval(() => void refresh(), 5000);
    return () => window.clearInterval(timer);
  }, [evaluating, openId, refresh]);

  return (
    <AdminGate loading={loading} user={user}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="mb-2 text-xs font-bold uppercase tracking-widest text-primary-700">Recruitment Management</p>
            <h1 className="text-3xl font-bold text-slate-900">Exam Reviews</h1>
            <p className="mt-1 max-w-3xl text-sm text-slate-500">
              Multiple-choice answers are marked automatically. AI suggests marks for written answers; open a review to approve or
              change them, then publish the result to the candidate.
            </p>
          </div>
          <button type="button" className={`${secondary} gap-2`} onClick={() => void refresh()}>
            <RefreshCw size={16} className={list.loading ? "animate-spin" : ""} /> Refresh
          </button>
        </div>

        {ai && (
          <div
            className={`flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl border px-4 py-3 text-sm ${
              ai.available ? "border-primary-100 bg-primary-50/60 text-primary-800" : "border-amber-200 bg-amber-50 text-amber-800"
            }`}
          >
            {ai.available ? <Sparkles size={17} className="shrink-0" /> : <AlertTriangle size={17} className="shrink-0" />}
            {ai.available ? (
              <span>
                AI evaluation is on · {ai.provider} <span className="font-mono text-xs">{ai.model}</span> ·{" "}
                {ai.autoEvaluate ? "written answers are evaluated automatically after submission" : "automatic evaluation is off"}
              </span>
            ) : (
              <span>{ai.reason} Reviewers can still mark written answers manually.</span>
            )}
            {isAdmin && (
              <Link href="/admin/settings/ai" className="ml-auto text-xs font-semibold underline-offset-2 hover:underline">
                AI Configuration
              </Link>
            )}
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          {(
            [
              { key: "SUBMITTED", label: "Awaiting review", value: counts?.SUBMITTED, icon: ShieldAlert, tone: "bg-amber-50 text-amber-700", ring: "border-amber-300 ring-2 ring-amber-100" },
              { key: "REVIEWED", label: "Result published", value: counts?.REVIEWED, icon: CheckCircle2, tone: "bg-emerald-50 text-emerald-700", ring: "border-emerald-300 ring-2 ring-emerald-100" },
            ] as const
          ).map(({ key, label: title, value, icon: Icon, tone, ring }) => (
            <button
              key={key}
              type="button"
              onClick={() => setStatus(status === key ? "ALL" : key)}
              className={`flex items-center justify-between rounded-2xl border bg-white p-4 text-left shadow-sm transition ${status === key ? ring : "border-slate-200 hover:border-slate-300"}`}
            >
              <span>
                <span className="block text-sm text-slate-500">{title}</span>
                <span className="mt-1 block text-2xl font-bold text-slate-900">{value ?? "–"}</span>
              </span>
              <span className={`rounded-xl p-3 ${tone}`}>
                <Icon size={22} />
              </span>
            </button>
          ))}
        </div>

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="grid gap-3 border-b border-slate-100 p-4 md:grid-cols-[1fr_240px_200px]">
            <input
              aria-label="Search attempts"
              className={input}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search candidate name, email or exam title..."
            />
            <select aria-label="Filter by exam" className={input} value={examId} onChange={(e) => setExamId(e.target.value)}>
              <option value="">All exams</option>
              {exams.map((e) => (
                <option key={e.id} value={e.id}>{e.title}</option>
              ))}
            </select>
            <select aria-label="Filter by review status" className={input} value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="ALL">All submitted exams</option>
              <option value="SUBMITTED">Awaiting review</option>
              <option value="REVIEWED">Result published</option>
            </select>
          </div>

          {list.error && <p className="m-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{list.error}</p>}

          <div className="overflow-x-auto">
            <table className={`w-full min-w-[1080px] text-left text-sm ${list.loading && list.items.length ? "opacity-60" : ""}`}>
              <thead className="bg-slate-50 text-xs uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3.5">Candidate</th>
                  <th className="px-4 py-3.5">Exam</th>
                  <th className="px-4 py-3.5">Submitted</th>
                  <th className="px-4 py-3.5">AI evaluation</th>
                  <th className="px-4 py-3.5">Written approved</th>
                  <th className="px-4 py-3.5">Violations</th>
                  <th className="px-4 py-3.5">Score</th>
                  <th className="px-4 py-3.5">Status</th>
                  <th className="px-5 py-3.5 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {list.items.map((row) => {
                  const total = row.exam.questions.reduce((n, q) => n + q.marks, 0);
                  const writtenCount = row.exam.questions.filter((q) => q.type === "DESCRIPTIVE").length;
                  const pending = row._count.answers;
                  const published = row.status === "REVIEWED";
                  const score = row.score ?? 0;
                  return (
                    <tr key={row.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3.5">
                        <p className="font-semibold text-slate-900">{row.user.name}</p>
                        <p className="text-xs text-slate-500">{row.user.email}</p>
                      </td>
                      <td className="px-4 py-3.5 text-slate-700">{row.exam.title}</td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-slate-600">{row.submittedAt ? when(row.submittedAt) : "—"}</td>
                      <td className="px-4 py-3.5">
                        <AiProgress ai={row.ai} />
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5">
                        {writtenCount ? (
                          <span className={`text-sm font-semibold ${pending ? "text-amber-700" : "text-emerald-700"}`}>
                            {writtenCount - pending} / {writtenCount}
                          </span>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <ViolationBadge attempt={row} onOpen={() => setReportId(row.id)} />
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5">
                        <span className="font-bold tabular-nums text-slate-900">
                          {fmt(score)} / {total}
                        </span>
                        {published && (
                          <span className={`block text-xs font-semibold ${score >= row.exam.passMark ? "text-emerald-700" : "text-rose-700"}`}>
                            {score >= row.exam.passMark ? "Passed" : "Not passed"}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${
                            published ? "bg-emerald-50 text-emerald-700 ring-emerald-200" : "bg-amber-50 text-amber-700 ring-amber-200"
                          }`}
                        >
                          {published ? <CheckCircle2 size={13} /> : <ShieldAlert size={13} />}
                          {published ? "Result published" : "Awaiting review"}
                        </span>
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="flex justify-center">
                          <button
                            type="button"
                            onClick={() => setOpenId(row.id)}
                            title="Open review"
                            aria-label={`Review ${row.user.name}`}
                            className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-primary-50 text-primary-700 hover:bg-primary-100"
                          >
                            <Eye size={17} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!list.items.length && (
              <p className="flex items-center justify-center gap-2 px-6 py-14 text-sm text-slate-500">
                {list.loading ? (
                  <>
                    <Loader2 size={16} className="animate-spin" /> Loading exam attempts…
                  </>
                ) : (
                  "No exam attempts match these filters."
                )}
              </p>
            )}
          </div>
          <Pagination
            page={list.page}
            pageSize={list.pageSize}
            total={list.total}
            onPageChange={list.setPage}
            onPageSizeChange={list.setPageSize}
            loading={list.loading}
            label="exam attempts"
          />
        </section>
      </div>
      {openId && (
        <ReviewModal attemptId={openId} ai={ai} onClose={() => setOpenId(null)} onChanged={() => void refresh()} onReport={setReportId} />
      )}
      {reportId && <ViolationReportModal attemptId={reportId} onClose={() => setReportId(null)} />}
    </AdminGate>
  );
}

/** One attempt's full review (AI suggestions, approvals, publishing) in a window. */
function ReviewModal({
  attemptId,
  ai,
  onClose,
  onChanged,
  onReport,
}: {
  attemptId: string;
  ai: AiState | null;
  onClose: () => void;
  onChanged: () => void;
  onReport: (id: string) => void;
}) {
  const [attempt, setAttempt] = useState<ReviewAttempt | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    try {
      setAttempt(await request<ReviewAttempt>(`/admin/attempts/${attemptId}`));
    } catch (e) {
      setError(errorText(e));
    }
  }, [attemptId]);

  useEffect(() => {
    void load();
  }, [load]);

  // Follow evaluations in progress until they finish.
  const evaluating = Boolean(attempt?.answers.some(busy));
  useEffect(() => {
    if (!evaluating) return;
    const timer = window.setInterval(() => void load(), 4000);
    return () => window.clearInterval(timer);
  }, [evaluating, load]);

  const changed = async () => {
    await load();
    onChanged();
  };

  return (
    <Modal size="xl" title="Exam review" onClose={onClose}>
      {error ? (
        <p className="m-6 rounded-xl bg-rose-50 p-4 text-sm text-rose-700">{error}</p>
      ) : !attempt ? (
        <p className="flex items-center justify-center gap-2 p-12 text-sm text-slate-500">
          <Loader2 size={16} className="animate-spin" /> Loading review…
        </p>
      ) : (
        <AttemptCard attempt={attempt} ai={ai} onChanged={changed} onReport={() => onReport(attempt.id)} embedded />
      )}
    </Modal>
  );
}

function AttemptCard({
  attempt,
  ai,
  onChanged,
  onReport,
  embedded = false,
}: {
  attempt: ReviewAttempt;
  ai: AiState | null;
  onChanged: () => Promise<void>;
  onReport: () => void;
  // Inside the review window: no card border of its own.
  embedded?: boolean;
}) {
  const [working, setWorking] = useState("");
  const dialog = useDialog();
  const mcq = attempt.answers.filter((a) => a.question.type === "MCQ");
  const written = attempt.answers.filter((a) => a.question.type === "DESCRIPTIVE");
  const questions = attempt.exam.questions ?? [];
  const mcqTotal = sum(questions.filter((q) => q.type === "MCQ").map((q) => q.marks));
  const writtenTotal = sum(questions.filter((q) => q.type === "DESCRIPTIVE").map((q) => q.marks));
  const totalMarks = mcqTotal + writtenTotal;
  const mcqScore = sum(mcq.map((a) => a.awardedMarks ?? 0));
  const approved = written.filter((a) => a.awardedMarks !== null);
  const writtenScore = sum(approved.map((a) => a.awardedMarks!));
  const finalScore = mcqScore + writtenScore;
  const unwritten = questions.filter((q) => q.type === "DESCRIPTIVE").length - written.length;
  const allApproved = approved.length === written.length && unwritten <= 0;
  const published = attempt.status === "REVIEWED";
  const toApprove = written.filter((a) => a.awardedMarks === null && a.aiStatus === "COMPLETED" && a.aiSuggestedMarks !== null);
  const canEvaluate = Boolean(ai?.available) && written.some((a) => a.textAnswer?.trim() && !busy(a));

  async function run(key: string, fn: () => Promise<unknown>, message?: string | ((r: any) => string)) {
    setWorking(key);
    try {
      const result = await fn();
      if (message) toast.success(typeof message === "function" ? message(result) : message);
      await onChanged();
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setWorking("");
    }
  }

  return (
    <section
      className={embedded ? "bg-white" : "rounded-2xl border border-slate-200 bg-white shadow-sm"}
      aria-label={`${attempt.user.name} — ${attempt.exam.title}`}
    >
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 p-5 md:p-6">
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-slate-900">
            {attempt.user.name} <span className="font-normal text-slate-400">—</span> {attempt.exam.title}
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            {attempt.user.email}
            {attempt.application && <> · Applied for {attempt.application.job.title}</>}
            {attempt.talentPoolMember && <> · Talent pool{attempt.talentPoolMember.department ? ` (${attempt.talentPoolMember.department.name})` : ""}</>}
            {attempt.submittedAt && <> · Submitted {new Date(attempt.submittedAt).toLocaleString()}</>}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ViolationBadge attempt={attempt} onOpen={onReport} />
          <span
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${
              published ? "bg-emerald-50 text-emerald-700 ring-emerald-200" : "bg-amber-50 text-amber-700 ring-amber-200"
            }`}
          >
            {published ? <CheckCircle2 size={13} /> : <ShieldAlert size={13} />}
            {published ? "Result published" : "Awaiting review"}
          </span>
        </div>
      </header>

      <div className="grid gap-3 p-5 sm:grid-cols-2 md:p-6 xl:grid-cols-4">
        <Stat label="Multiple choice" value={`${fmt(mcqScore)} / ${fmt(mcqTotal)}`} note="Marked automatically" />
        <Stat
          label="Written answers"
          value={`${fmt(writtenScore)} / ${fmt(writtenTotal)}`}
          note={`${approved.length} of ${written.length + Math.max(unwritten, 0)} approved`}
        />
        <Stat
          label="Final score"
          value={`${fmt(finalScore)} / ${fmt(totalMarks)}`}
          note={allApproved ? (finalScore >= attempt.exam.passMark ? `Pass (pass mark ${attempt.exam.passMark})` : `Below pass mark (${attempt.exam.passMark})`) : "Pending approvals"}
          tone={allApproved ? (finalScore >= attempt.exam.passMark ? "good" : "bad") : undefined}
        />
        <div className="flex flex-col justify-center gap-2 rounded-xl border border-slate-200 p-3">
          {canEvaluate && (
            <button
              type="button"
              disabled={Boolean(working)}
              onClick={() => void run("evaluate", () => post(`/admin/attempts/${attempt.id}/ai-evaluate`, {}), (r) => r?.message ?? "Queued")}
              className={`${secondary} h-10 gap-2 text-xs`}
            >
              {working === "evaluate" ? <Loader2 size={15} className="animate-spin" /> : <Bot size={15} />} Evaluate all with AI
            </button>
          )}
          {toApprove.length > 0 && (
            <button
              type="button"
              disabled={Boolean(working)}
              onClick={() =>
                void run("approve-all", () => post(`/admin/attempts/${attempt.id}/approve-ai`, {}), (r) => `Approved ${r?.approved ?? 0} AI suggestion${r?.approved === 1 ? "" : "s"}`)
              }
              className={`${secondary} h-10 gap-2 text-xs`}
            >
              {working === "approve-all" ? <Loader2 size={15} className="animate-spin" /> : <CheckCheck size={15} />} Approve all AI marks ({toApprove.length})
            </button>
          )}
          <button
            type="button"
            disabled={published || !allApproved || Boolean(working)}
            title={published ? "Already published" : allApproved ? "Publish the final result to the candidate" : "Approve the marks of every written answer first"}
            onClick={async () => {
              const ok = await dialog.confirm({
                title: "Publish this result?",
                message: (
                  <>
                    <strong className="text-slate-900">{attempt.user.name}</strong> scored{" "}
                    <strong className="text-slate-900">
                      {fmt(finalScore)} / {fmt(totalMarks)}
                    </strong>
                    . The candidate will be notified by email and in the portal.
                  </>
                ),
                confirmLabel: "Publish result",
              });
              if (!ok) return;
              void run("publish", () => post(`/admin/attempts/${attempt.id}/finalize`, { notes: "Reviewed" }), "Result published");
            }}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-primary-600 px-4 text-xs font-semibold text-white hover:bg-primary-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {working === "publish" ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
            {published ? "Result published" : "Approve & publish result"}
          </button>
        </div>
      </div>

      {mcq.length > 0 && (
        <details className="group border-t border-slate-100 px-5 py-4 md:px-6">
          <summary className="cursor-pointer text-sm font-semibold text-slate-700">
            Multiple-choice answers · {fmt(mcqScore)} / {fmt(mcqTotal)} (marked automatically)
          </summary>
          <ol className="mt-3 space-y-2">
            {mcq.map((a) => {
              const options = a.question.options ?? [];
              const correct = a.selectedOption !== null && a.selectedOption === a.question.correctOption;
              return (
                <li key={a.id} className="flex flex-wrap items-start justify-between gap-3 rounded-xl bg-slate-50 px-3.5 py-2.5 text-sm">
                  <span className="min-w-0 flex-1">
                    <span className="rich-content block text-slate-800" dangerouslySetInnerHTML={{ __html: sanitizeHtml(a.question.prompt) }} />
                    <span className="mt-1 block text-xs text-slate-500">
                      Answer: {a.selectedOption === null ? "Not answered" : options[a.selectedOption] ?? `Option ${a.selectedOption + 1}`}
                      {!correct && a.question.correctOption !== null && <> · Correct: {options[a.question.correctOption] ?? `Option ${a.question.correctOption + 1}`}</>}
                    </span>
                  </span>
                  <span className={`inline-flex items-center gap-1 text-xs font-semibold ${correct ? "text-emerald-700" : "text-rose-700"}`}>
                    {correct ? <CheckCircle2 size={14} /> : <XCircle size={14} />} {fmt(a.awardedMarks ?? 0)} / {a.question.marks}
                  </span>
                </li>
              );
            })}
          </ol>
        </details>
      )}

      {written.length > 0 && (
        <div className="space-y-4 border-t border-slate-100 p-5 md:p-6">
          <h3 className="text-sm font-bold uppercase tracking-wide text-slate-500">Written answers</h3>
          {written.map((answer, i) => (
            <WrittenAnswer key={answer.id} index={i + 1} answer={answer} ai={ai} onChanged={onChanged} />
          ))}
        </div>
      )}
    </section>
  );
}

function Stat({ label: title, value, note, tone }: { label: string; value: string; note: string; tone?: "good" | "bad" }) {
  return (
    <div className="rounded-xl border border-slate-200 p-3.5">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums text-slate-900">{value}</p>
      <p className={`mt-0.5 text-xs ${tone === "good" ? "font-semibold text-emerald-700" : tone === "bad" ? "font-semibold text-rose-700" : "text-slate-500"}`}>{note}</p>
    </div>
  );
}

function AiStatusBadge({ answer }: { answer: ReviewAnswer }) {
  const map: Record<string, { text: string; tone: string; icon: JSX.Element }> = {
    NONE: { text: "Not evaluated", tone: "bg-slate-100 text-slate-600 ring-slate-200", icon: <CircleSlash size={13} /> },
    PENDING: { text: "Queued", tone: "bg-sky-50 text-sky-700 ring-sky-200", icon: <Loader2 size={13} className="animate-spin" /> },
    PROCESSING: { text: "Evaluating…", tone: "bg-sky-50 text-sky-700 ring-sky-200", icon: <Loader2 size={13} className="animate-spin" /> },
    COMPLETED: { text: "AI evaluated", tone: "bg-violet-50 text-violet-700 ring-violet-200", icon: <Sparkles size={13} /> },
    FAILED: { text: "AI evaluation failed", tone: "bg-rose-50 text-rose-700 ring-rose-200", icon: <XCircle size={13} /> },
    SKIPPED: { text: "No answer", tone: "bg-slate-100 text-slate-600 ring-slate-200", icon: <CircleSlash size={13} /> },
  };
  const s = map[answer.aiStatus ?? "NONE"];
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${s.tone}`}>
      {s.icon} {s.text}
    </span>
  );
}

function WrittenAnswer({ index, answer, ai, onChanged }: { index: number; answer: ReviewAnswer; ai: AiState | null; onChanged: () => Promise<void> }) {
  const max = answer.question.marks;
  const [marks, setMarks] = useState(answer.awardedMarks !== null ? String(answer.awardedMarks) : answer.aiSuggestedMarks !== null ? String(answer.aiSuggestedMarks) : "");
  const [feedback, setFeedback] = useState(answer.feedback ?? "");
  const [working, setWorking] = useState("");
  const promptHtml = useMemo(() => sanitizeHtml(answer.question.prompt), [answer.question.prompt]);
  const approved = answer.awardedMarks !== null;
  const hasSuggestion = answer.aiSuggestedMarks !== null && (answer.aiStatus === "COMPLETED" || answer.aiStatus === "SKIPPED");
  const suggestionApproved = approved && answer.marksSource !== "MANUAL" && answer.awardedMarks === answer.aiSuggestedMarks;
  const flags = answer.aiFlags ?? [];
  const answered = Boolean(answer.textAnswer?.trim());

  // Show new values from the server (approvals, new AI results).
  useEffect(() => {
    setMarks(answer.awardedMarks !== null ? String(answer.awardedMarks) : answer.aiSuggestedMarks !== null ? String(answer.aiSuggestedMarks) : "");
  }, [answer.awardedMarks, answer.aiSuggestedMarks]);
  useEffect(() => setFeedback(answer.feedback ?? ""), [answer.feedback]);

  async function run(key: string, fn: () => Promise<unknown>, message: string) {
    setWorking(key);
    try {
      await fn();
      toast.success(message);
      await onChanged();
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setWorking("");
    }
  }

  function saveManual() {
    const value = Number(marks);
    if (marks.trim() === "" || !Number.isFinite(value) || value < 0 || value > max) return toast.error(`Enter marks between 0 and ${max}`);
    void run("manual", () => patch(`/admin/answers/${answer.id}`, { awardedMarks: value, feedback }), "Marks saved and approved");
  }

  const reEvaluate = () => void run("ai", () => post(`/admin/answers/${answer.id}/ai-evaluate`, {}), "Queued for AI evaluation");

  return (
    <article className="rounded-2xl border border-slate-200" aria-label={`Written answer ${index}`}>
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-4 py-3.5">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold uppercase tracking-wide text-slate-400">Question {index} · {max} marks</p>
          <div className="rich-content mt-1 text-sm font-medium text-slate-900" dangerouslySetInnerHTML={{ __html: promptHtml }} />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <AiStatusBadge answer={answer} />
          {approved ? (
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200">
              <CheckCircle2 size={13} /> Approved
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-700 ring-1 ring-inset ring-amber-200">
              Awaiting approval
            </span>
          )}
        </div>
      </div>

      <div className="px-4 py-3.5">
        <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">Candidate&apos;s answer</p>
        {answered ? (
          <p className="max-h-72 overflow-y-auto whitespace-pre-wrap break-words rounded-xl bg-slate-50 px-3.5 py-3 text-sm leading-6 text-slate-800">{answer.textAnswer}</p>
        ) : (
          <p className="rounded-xl bg-slate-50 px-3.5 py-3 text-sm italic text-slate-500">No answer submitted</p>
        )}
      </div>

      <div className="grid gap-4 border-t border-slate-100 p-4 lg:grid-cols-2">
        {/* AI evaluation */}
        <div className="rounded-xl border border-violet-100 bg-violet-50/40 p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
              <Sparkles size={15} className="text-violet-600" /> AI evaluation
            </p>
            {answered && ai?.available && !busy(answer) && (
              <button type="button" onClick={reEvaluate} disabled={Boolean(working)} className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold text-primary-700 hover:bg-primary-50 disabled:opacity-50">
                {working === "ai" ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
                {answer.aiStatus ? "Re-evaluate with AI" : "Evaluate with AI"}
              </button>
            )}
          </div>

          {busy(answer) ? (
            <p className="mt-3 flex items-center gap-2 text-sm text-slate-600">
              <Loader2 size={15} className="animate-spin text-sky-600" />
              {answer.aiStatus === "PROCESSING" ? "Evaluating this answer…" : "Waiting in the evaluation queue…"}
              {answer.aiError && <span className="text-xs text-amber-700">({answer.aiError})</span>}
            </p>
          ) : answer.aiStatus === "FAILED" ? (
            <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
              {sentence(answer.aiError || "The AI couldn't evaluate this answer")} Mark it manually or try again.
            </p>
          ) : answer.aiStatus === "SKIPPED" ? (
            <p className="mt-3 text-sm text-slate-600">{answer.aiFeedback}</p>
          ) : answer.aiStatus === "COMPLETED" && answer.aiSuggestedMarks !== null ? (
            <div className="mt-3 space-y-3">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <p className="text-2xl font-bold tabular-nums text-slate-900">
                  {fmt(answer.aiSuggestedMarks)} <span className="text-base font-semibold text-slate-400">/ {max}</span>
                </p>
                <span className="text-xs text-slate-500">
                  suggested
                  {answer.aiConfidence && <> · {answer.aiConfidence} confidence</>}
                  {answer.aiLanguage && <> · {LANGUAGES[answer.aiLanguage] ?? answer.aiLanguage}</>}
                </span>
              </div>
              {flags.includes("possible_prompt_injection") && (
                <p className="flex items-start gap-2 rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                  <ShieldAlert size={15} className="mt-px shrink-0" /> This answer seems to contain instructions aimed at the AI grader. It was told to ignore them — review the marks carefully.
                </p>
              )}
              {flags.includes("answer_truncated") && (
                <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">Very long answer: only the first part was evaluated.</p>
              )}
              {answer.aiFeedback && <p className="text-sm leading-6 text-slate-700">{answer.aiFeedback}</p>}
              {(answer.aiCorrectPoints?.length ?? 0) > 0 && (
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">Correct points</p>
                  <ul className="mt-1 space-y-1">
                    {answer.aiCorrectPoints!.map((p, i) => (
                      <li key={i} className="flex gap-2 text-sm text-slate-700">
                        <CheckCircle2 size={15} className="mt-0.5 shrink-0 text-emerald-600" /> {p}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {(answer.aiMissingPoints?.length ?? 0) > 0 && (
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-amber-700">Missing points</p>
                  <ul className="mt-1 space-y-1">
                    {answer.aiMissingPoints!.map((p, i) => (
                      <li key={i} className="flex gap-2 text-sm text-slate-700">
                        <AlertTriangle size={15} className="mt-0.5 shrink-0 text-amber-600" /> {p}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <p className="text-[11px] text-slate-400">
                {answer.aiModel}
                {answer.aiEvaluatedAt && <> · {new Date(answer.aiEvaluatedAt).toLocaleString()}</>} · AI marks are a suggestion until approved
              </p>
            </div>
          ) : (
            <p className="mt-3 text-sm text-slate-500">
              {ai?.available ? "Not evaluated yet." : "AI evaluation isn't available. Mark this answer manually."}
            </p>
          )}
        </div>

        {/* Final marks */}
        <div className="rounded-xl border border-slate-200 p-3.5">
          <p className="text-sm font-bold text-slate-900">Final marks</p>
          {approved ? (
            <p className="mt-2 text-sm text-slate-700">
              <span className="text-2xl font-bold tabular-nums text-slate-900">{fmt(answer.awardedMarks!)}</span>
              <span className="font-semibold text-slate-400"> / {max}</span>
              <span className="mt-0.5 block text-xs text-slate-500">
                {SOURCES[answer.marksSource ?? ""] ?? "Approved"}
                {answer.reviewedBy && <> by {answer.reviewedBy.name}</>}
                {answer.reviewedAt && <> · {new Date(answer.reviewedAt).toLocaleString()}</>}
              </span>
            </p>
          ) : (
            <p className="mt-2 text-sm text-slate-500">Not approved yet — counts towards the score once approved.</p>
          )}

          {hasSuggestion && !suggestionApproved && answer.aiStatus === "COMPLETED" && (
            <button
              type="button"
              disabled={Boolean(working)}
              onClick={() => void run("approve", () => post(`/admin/answers/${answer.id}/approve`, {}), "AI marks approved")}
              className="mt-3 inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-primary-600 px-4 text-sm font-semibold text-white hover:bg-primary-700 disabled:opacity-50"
            >
              {working === "approve" ? <Loader2 size={15} className="animate-spin" /> : <CheckCircle2 size={15} />}
              Approve AI marks ({fmt(answer.aiSuggestedMarks!)} / {max})
            </button>
          )}

          <div className="mt-3 grid gap-3 sm:grid-cols-[130px_1fr]">
            <label className={label}>
              {approved ? "Change marks" : "Manual marks"}
              <input
                className={input}
                type="number"
                inputMode="decimal"
                min={0}
                max={max}
                step={0.5}
                value={marks}
                onChange={(e) => setMarks(e.target.value)}
                aria-label={`Manual marks for question ${index} (0 to ${max})`}
              />
            </label>
            <label className={label}>
              Reviewer feedback <span className="text-xs font-normal text-slate-400">(optional)</span>
              <textarea className={input} rows={2} value={feedback} onChange={(e) => setFeedback(e.target.value)} maxLength={5000} />
            </label>
          </div>
          <button type="button" disabled={Boolean(working)} onClick={saveManual} className={`${secondary} mt-3 h-10 w-full gap-2`}>
            {working === "manual" ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />} Save as final marks
          </button>
        </div>
      </div>
    </article>
  );
}
