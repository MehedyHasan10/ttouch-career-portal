"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import toast from "react-hot-toast";
import { CheckCircle2, CircleSlash, Loader2, PencilLine, Save, Send, Sparkles, XCircle } from "lucide-react";
import { patch, post, request } from "@/lib/api";
import { sanitizeHtml } from "@/lib/sanitizeHtml";
import { useDialog } from "@/lib/dialog";
import Modal from "./Modal";

type SheetAnswer = {
  id: string;
  selectedOption: number | null;
  textAnswer: string | null;
  awardedMarks: number | null;
  feedback: string | null;
  aiStatus: string | null;
  aiSuggestedMarks: number | null;
  marksSource: string | null;
  reviewedAt: string | null;
  reviewedBy: { name: string } | null;
  question: { id: string; prompt: string; type: "MCQ" | "DESCRIPTIVE"; options: string[] | null; correctOption: number | null; marks: number };
};

type Sheet = {
  id: string;
  status: "SUBMITTED" | "REVIEWED";
  score: number | null;
  submittedAt: string | null;
  user: { name: string; email: string };
  exam: { title: string; passMark: number; questions: { id: string; type: "MCQ" | "DESCRIPTIVE"; marks: number }[] };
  application: { job: { title: string } } | null;
  talentPoolMember: { department: { name: string } | null } | null;
  answers: SheetAnswer[];
};

const LETTERS = "ABCDEFGHIJ";
const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
const input =
  "w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-primary-400 focus:ring-4 focus:ring-primary-50";

function Prompt({ html }: { html: string }) {
  return <div className="rich-content min-w-0 flex-1 text-[15px] font-semibold text-slate-900" dangerouslySetInnerHTML={{ __html: sanitizeHtml(html) }} />;
}

/** Multiple choice: options with the correct one in green and a wrong pick in red. */
function McqAnswer({ index, answer }: { index: number; answer: SheetAnswer }) {
  const options = answer.question.options ?? [];
  const selected = answer.selectedOption;
  const correctIndex = answer.question.correctOption;
  const correct = selected !== null && selected === correctIndex;
  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-5" aria-label={`Question ${index}`}>
      <div className="flex items-start gap-3">
        <span className="mt-0.5 shrink-0 text-sm font-bold text-slate-400">{index}.</span>
        <Prompt html={answer.question.prompt} />
        <span className="flex shrink-0 items-center gap-1.5">
          {correct ? (
            <CheckCircle2 size={22} className="text-emerald-600" aria-label="Correct" />
          ) : (
            <XCircle size={22} className="text-rose-600" aria-label={selected === null ? "Not answered" : "Wrong"} />
          )}
          <span className="text-sm font-bold tabular-nums text-slate-700">
            {fmt(answer.awardedMarks ?? 0)}/{answer.question.marks}
          </span>
        </span>
      </div>
      <ol className="mt-4 space-y-1.5 pl-6">
        {options.map((option, i) => {
          const isCorrect = i === correctIndex;
          const isPicked = i === selected;
          return (
            <li
              key={i}
              className={`flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg px-3 py-2 text-sm ${
                isPicked && !isCorrect ? "ring-2 ring-inset ring-rose-400 bg-rose-50/60" : isPicked ? "bg-emerald-50" : ""
              }`}
            >
              <span className="w-4 shrink-0 font-semibold text-slate-500">{LETTERS[i]}</span>
              <span className={`min-w-0 flex-1 ${isCorrect ? "font-semibold text-emerald-700" : isPicked ? "font-semibold text-rose-700" : "text-slate-700"}`}>
                {option}
              </span>
              {isPicked && (
                <span className={`text-xs font-semibold ${isCorrect ? "text-emerald-700" : "text-rose-700"}`}>Candidate&apos;s answer</span>
              )}
              {isCorrect && !isPicked && <span className="text-xs font-semibold text-emerald-700">Correct answer</span>}
            </li>
          );
        })}
      </ol>
      {selected === null && <p className="mt-2 pl-6 text-xs font-semibold text-rose-600">Not answered</p>}
    </article>
  );
}

/** Written answer: the reviewer sets the final marks. */
function WrittenAnswer({ index, answer, editable, onSaved }: { index: number; answer: SheetAnswer; editable: boolean; onSaved: () => Promise<void> }) {
  const max = answer.question.marks;
  const [marks, setMarks] = useState(answer.awardedMarks !== null ? String(answer.awardedMarks) : answer.aiSuggestedMarks !== null ? String(answer.aiSuggestedMarks) : "");
  const [feedback, setFeedback] = useState(answer.feedback ?? "");
  const [saving, setSaving] = useState(false);
  const approved = answer.awardedMarks !== null;

  async function save() {
    const value = Number(marks);
    if (marks.trim() === "" || !Number.isFinite(value) || value < 0 || value > max) return toast.error(`Enter marks between 0 and ${max}`);
    setSaving(true);
    try {
      await patch(`/admin/answers/${answer.id}`, { awardedMarks: value, feedback });
      toast.success("Marks saved");
      await onSaved();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Unable to save marks");
    } finally {
      setSaving(false);
    }
  }

  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-5" aria-label={`Question ${index}`}>
      <div className="flex items-start gap-3">
        <span className="mt-0.5 shrink-0 text-sm font-bold text-slate-400">{index}.</span>
        <Prompt html={answer.question.prompt} />
        <span className="flex shrink-0 items-center gap-1.5">
          {approved ? <CheckCircle2 size={20} className="text-emerald-600" aria-label="Marked" /> : <PencilLine size={20} className="text-amber-600" aria-label="Needs marks" />}
          <span className="text-sm font-bold tabular-nums text-slate-700">
            {approved ? fmt(answer.awardedMarks!) : "–"}/{max}
          </span>
        </span>
      </div>
      <div className="mt-4 pl-6">
        <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">Candidate&apos;s answer · written</p>
        {answer.textAnswer?.trim() ? (
          <p className="max-h-60 overflow-y-auto whitespace-pre-wrap break-words rounded-xl bg-slate-50 px-3.5 py-3 text-sm leading-6 text-slate-800">{answer.textAnswer}</p>
        ) : (
          <p className="flex items-center gap-2 rounded-xl bg-slate-50 px-3.5 py-3 text-sm italic text-slate-500">
            <CircleSlash size={15} /> No answer submitted
          </p>
        )}
        {answer.aiSuggestedMarks !== null && answer.aiStatus === "COMPLETED" && (
          <p className="mt-2 flex items-center gap-1.5 text-xs text-violet-700">
            <Sparkles size={13} /> AI suggested {fmt(answer.aiSuggestedMarks)}/{max} —{" "}
            <Link href="/admin/reviews" className="font-semibold underline-offset-2 hover:underline">
              see the AI feedback in Exam Reviews
            </Link>
          </p>
        )}
        {approved && (
          <p className="mt-2 text-xs text-slate-500">
            Final marks {fmt(answer.awardedMarks!)}/{max}
            {answer.reviewedBy && <> · by {answer.reviewedBy.name}</>}
            {answer.reviewedAt && <> · {new Date(answer.reviewedAt).toLocaleString()}</>}
          </p>
        )}
        {editable && (
          <div className="mt-3 grid gap-3 sm:grid-cols-[130px_1fr_auto] sm:items-end">
            <label className="text-sm font-medium text-slate-700">
              Marks (0–{max})
              <input
                className={`${input} mt-1`}
                type="number"
                inputMode="decimal"
                min={0}
                max={max}
                step={0.5}
                value={marks}
                onChange={(e) => setMarks(e.target.value)}
                aria-label={`Marks for question ${index}`}
              />
            </label>
            <label className="text-sm font-medium text-slate-700">
              Feedback <span className="text-xs font-normal text-slate-400">(optional)</span>
              <textarea className={`${input} mt-1`} rows={1} value={feedback} maxLength={5000} onChange={(e) => setFeedback(e.target.value)} />
            </label>
            <button
              type="button"
              onClick={() => void save()}
              disabled={saving}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-primary-600 px-4 text-sm font-semibold text-white hover:bg-primary-700 disabled:opacity-50"
            >
              {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />} Save
            </button>
          </div>
        )}
      </div>
    </article>
  );
}

/** One candidate's submitted exam: MCQs marked automatically, written answers marked here. */
export default function AnswerSheetModal({ attemptId, onClose, onChanged }: { attemptId: string; onClose: () => void; onChanged: () => void }) {
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [error, setError] = useState("");
  const [publishing, setPublishing] = useState(false);
  const dialog = useDialog();

  const load = useCallback(async () => {
    try {
      setSheet(await request<Sheet>(`/admin/attempts/${attemptId}`));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load the answer sheet");
    }
  }, [attemptId]);

  useEffect(() => {
    void load();
  }, [load]);

  const refresh = async () => {
    await load();
    onChanged();
  };

  const mcq = sheet?.answers.filter((a) => a.question.type === "MCQ") ?? [];
  const written = sheet?.answers.filter((a) => a.question.type === "DESCRIPTIVE") ?? [];
  const questions = sheet?.exam.questions ?? [];
  const total = sum(questions.map((q) => q.marks));
  const mcqTotal = sum(questions.filter((q) => q.type === "MCQ").map((q) => q.marks));
  const mcqScore = sum(mcq.map((a) => a.awardedMarks ?? 0));
  const correct = mcq.filter((a) => a.selectedOption !== null && a.selectedOption === a.question.correctOption).length;
  const pending = written.filter((a) => a.awardedMarks === null).length;
  const finalScore = sum(sheet?.answers.map((a) => a.awardedMarks ?? 0) ?? []);
  const published = sheet?.status === "REVIEWED";

  async function publish() {
    if (!sheet) return;
    const ok = await dialog.confirm({
      title: "Publish this result?",
      message: (
        <>
          <strong className="text-slate-900">{sheet.user.name}</strong> scored{" "}
          <strong className="text-slate-900">
            {fmt(finalScore)} / {total}
          </strong>{" "}
          ({finalScore >= sheet.exam.passMark ? "passed" : "below the pass mark"}). The candidate will be notified by email and in the portal.
        </>
      ),
      confirmLabel: "Publish result",
    });
    if (!ok) return;
    setPublishing(true);
    try {
      await post(`/admin/attempts/${sheet.id}/finalize`, { notes: "Reviewed" });
      toast.success("Result published");
      await refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Unable to publish the result");
    } finally {
      setPublishing(false);
    }
  }

  return (
    <Modal
      size="lg"
      title={sheet ? `${sheet.user.name} — ${sheet.exam.title}` : "Answer sheet"}
      subtitle={
        sheet && (
          <span>
            {sheet.user.email}
            {sheet.application && <> · Applied for {sheet.application.job.title}</>}
            {sheet.talentPoolMember && <> · Talent pool{sheet.talentPoolMember.department ? ` (${sheet.talentPoolMember.department.name})` : ""}</>}
            {sheet.submittedAt && <> · Submitted {new Date(sheet.submittedAt).toLocaleString()}</>}
          </span>
        )
      }
      onClose={onClose}
      locked={publishing}
      footer={
        sheet && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-slate-600">
              {published ? (
                <span className="font-semibold text-emerald-700">Result published</span>
              ) : pending ? (
                <span className="font-semibold text-amber-700">
                  {pending} written answer{pending === 1 ? "" : "s"} still need{pending === 1 ? "s" : ""} marks
                </span>
              ) : (
                "All marks are final — ready to publish."
              )}
            </p>
            <div className="flex gap-2">
              <button type="button" onClick={onClose} className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">
                Close
              </button>
              {!published && (
                <button
                  type="button"
                  onClick={() => void publish()}
                  disabled={publishing || pending > 0}
                  title={pending ? "Mark every written answer first" : undefined}
                  className="inline-flex items-center gap-2 rounded-xl bg-primary-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {publishing ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />} Publish result
                </button>
              )}
            </div>
          </div>
        )
      }
    >
      {error ? (
        <p className="m-6 rounded-xl bg-rose-50 p-4 text-sm text-rose-700">{error}</p>
      ) : !sheet ? (
        <p className="flex items-center justify-center gap-2 p-12 text-sm text-slate-500">
          <Loader2 size={16} className="animate-spin" /> Loading answer sheet…
        </p>
      ) : (
        <div className="space-y-4 bg-slate-50 p-4 sm:p-6">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-white p-3.5">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Multiple choice</p>
              <p className="mt-1 text-xl font-bold tabular-nums text-slate-900">
                {fmt(mcqScore)} / {fmt(mcqTotal)}
              </p>
              <p className="text-xs text-slate-500">
                {correct} of {mcq.length} correct · marked automatically
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3.5">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Written</p>
              <p className="mt-1 text-xl font-bold tabular-nums text-slate-900">
                {fmt(sum(written.map((a) => a.awardedMarks ?? 0)))} / {fmt(total - mcqTotal)}
              </p>
              <p className="text-xs text-slate-500">{written.length ? `${written.length - pending} of ${written.length} marked` : "No written questions"}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3.5">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Total</p>
              <p className="mt-1 text-xl font-bold tabular-nums text-slate-900">
                {fmt(finalScore)} / {fmt(total)}
              </p>
              <p className={`text-xs font-semibold ${pending ? "text-slate-500" : finalScore >= sheet.exam.passMark ? "text-emerald-700" : "text-rose-700"}`}>
                {pending ? `Pass mark ${sheet.exam.passMark}` : finalScore >= sheet.exam.passMark ? `Passed (pass mark ${sheet.exam.passMark})` : `Below pass mark (${sheet.exam.passMark})`}
              </p>
            </div>
          </div>
          {sheet.answers.map((answer, i) =>
            answer.question.type === "MCQ" ? (
              <McqAnswer key={answer.id} index={i + 1} answer={answer} />
            ) : (
              <WrittenAnswer key={`${answer.id}-${answer.awardedMarks}`} index={i + 1} answer={answer} editable onSaved={refresh} />
            ),
          )}
        </div>
      )}
    </Modal>
  );
}
