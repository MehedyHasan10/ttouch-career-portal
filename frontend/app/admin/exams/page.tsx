"use client";

import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { post, request } from "@/lib/api";
import { useAdminData } from "@/components/admin/useAdminData";
import AdminGate from "@/components/admin/AdminGate";
import ExamRichTextEditor from "@/components/admin/ExamRichTextEditor";
import Pagination from "@/components/admin/Pagination";
import { useDebouncedValue, usePagedList } from "@/components/admin/usePagedList";
import InviteCandidatesModal, { type InviteExam } from "@/components/admin/InviteCandidatesModal";
import InvitationHistoryModal from "@/components/admin/InvitationHistoryModal";
import ExamPreviewModal from "@/components/admin/ExamPreviewModal";
import ExamSecurityModal from "@/components/admin/ExamSecurityModal";
import ExamScheduleModal, { scheduleProblem } from "@/components/admin/ExamScheduleModal";
import {
  BookOpen,
  CalendarClock,
  CheckCircle2,
  Clock3,
  Eye,
  ShieldCheck,
  FileQuestion,
  History,
  Plus,
  RefreshCw,
  Search,
  Send,
  Trash2,
} from "lucide-react";

type Question = {
  id: string;
  prompt: string;
  type: "MCQ" | "DESCRIPTIVE";
  options: string[];
  correctOption: number;
  marks: number;
  rubric: string;
  // Model answer for written questions; given to the AI evaluator.
  referenceAnswer: string;
};
type Exam = {
  id: string;
  title: string;
  durationMinutes: number;
  passMark: number;
  published: boolean;
  examDate: string | null;
  entryClosesAt: string | null;
  totalMarks: number;
  _count: { questions: number };
  invitations: { PENDING: number; SENT: number; FAILED: number };
};
type ExamStats = { stats: { total: number; published: number } };
type ExamPayload = {
  title: string;
  durationMinutes: number;
  passMark: number;
  published: boolean;
  examDate: string | null;
  entryClosesAt: string | null;
  instructions: string;
  questions: (Omit<Question, "id" | "referenceAnswer"> & { referenceAnswer?: string })[];
};

let nextQuestionId = 0;
const newQuestion = (): Question => ({
  id: `question-${++nextQuestionId}`,
  prompt: "",
  type: "MCQ",
  options: ["", "", "", ""],
  correctOption: 0,
  marks: 10,
  rubric: "",
  referenceAnswer: "",
});
const plainText = (html: string) =>
  html
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .trim();
const field =
  "w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-primary-400 focus:ring-2 focus:ring-primary-100";
const caption =
  "mb-2 block text-xs font-bold uppercase tracking-wide text-slate-600";
const primary =
  "inline-flex items-center justify-center gap-2 rounded-xl bg-primary-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-primary-700 disabled:cursor-not-allowed disabled:opacity-50";
const secondary =
  "inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-40";
const shortDate = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

const iconButton =
  "inline-flex h-10 w-10 items-center justify-center rounded-xl transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-600";

const SORTS = [
  { value: "createdAt:desc", label: "Newest first" },
  { value: "createdAt:asc", label: "Oldest first" },
  { value: "title:asc", label: "Title A–Z" },
  { value: "examDate:asc", label: "Exam date" },
];

export default function Page() {
  const { user, loading } = useAdminData([]);
  const [title, setTitle] = useState("");
  const [durationMinutes, setDurationMinutes] = useState(30);
  const [passMark, setPassMark] = useState(50);
  const [published, setPublished] = useState(true);
  const [examDate, setExamDate] = useState("");
  const [entryClosesAt, setEntryClosesAt] = useState("");
  const [instructions, setInstructions] = useState("");
  const [questions, setQuestions] = useState<Question[]>(() => [newQuestion()]);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("ALL");
  const [sort, setSort] = useState(SORTS[0].value);
  const [applicationCount, setApplicationCount] = useState<number | null>(null);
  // The exam being submitted (a snapshot of the form) or an existing one.
  const [inviting, setInviting] = useState<{ exam: InviteExam; payload?: ExamPayload } | null>(null);
  const [history, setHistory] = useState<{ id: string; title: string } | null>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [securityExam, setSecurityExam] = useState<{ id: string; title: string } | null>(null);
  const [scheduleExam, setScheduleExam] = useState<Exam | null>(null);

  const debouncedSearch = useDebouncedValue(search, 300);
  const [sortKey, order] = sort.split(":");
  const exams = usePagedList<Exam, ExamStats>("/admin/exams", {
    search: debouncedSearch,
    status,
    sort: sortKey,
    order,
  });

  const loadApplicationCount = () =>
    request<{ applications: { total: number } }>("/admin/stats")
      .then((s) => setApplicationCount(s.applications.total))
      .catch(() => setApplicationCount(null));

  useEffect(() => {
    if (user) void loadApplicationCount();
  }, [user]);

  const refresh = async () => {
    await Promise.all([exams.refresh(), loadApplicationCount()]);
  };

  const updateQuestion = (id: string, changes: Partial<Question>) =>
    setQuestions((previous) =>
      previous.map((q) => (q.id === id ? { ...q, ...changes } : q)),
    );
  const totalMarks = questions.reduce(
    (sum, q) => sum + Number(q.marks || 0),
    0,
  );

  const resetForm = () => {
    setTitle("");
    setDurationMinutes(30);
    setPassMark(50);
    setPublished(true);
    setExamDate("");
    setEntryClosesAt("");
    setInstructions("");
    setQuestions([newQuestion()]);
  };

  // Validates the form and opens candidate selection; nothing is saved yet.
  const submit = () => {
    if (title.trim().length < 3) return toast.error("Enter an exam title (at least 3 characters)");
    if (!Number.isFinite(durationMinutes) || durationMinutes < 1 || durationMinutes > 240)
      return toast.error("Duration must be between 1 and 240 minutes");
    if (!Number.isFinite(passMark) || passMark < 0 || passMark > totalMarks)
      return toast.error(
        "Pass mark must be between 0 and total question marks",
      );
    const scheduleError = scheduleProblem(examDate, entryClosesAt);
    if (scheduleError) return toast.error(scheduleError);
    if (instructions.length > 5000)
      return toast.error("Instructions must be at most 5000 characters");
    if (!questions.length) return toast.error("Add at least one question");
    for (let i = 0; i < questions.length; i++) {
      const q = questions[i];
      if (!plainText(q.prompt))
        return toast.error(`Question ${i + 1} needs a prompt`);
      if (!Number.isFinite(q.marks) || q.marks < 1)
        return toast.error(`Question ${i + 1} needs valid marks`);
      if (q.type === "MCQ" && q.options.some((o) => !o.trim()))
        return toast.error(`Complete all options in question ${i + 1}`);
      if (q.type === "DESCRIPTIVE" && !plainText(q.rubric))
        return toast.error(`Question ${i + 1} needs an evaluation rubric`);
    }
    const payload: ExamPayload = {
      title: title.trim(),
      durationMinutes,
      passMark,
      published,
      examDate: examDate ? new Date(examDate).toISOString() : null,
      entryClosesAt: entryClosesAt ? new Date(entryClosesAt).toISOString() : null,
      instructions: instructions.trim(),
      questions: questions.map(({ id, referenceAnswer, ...question }) => ({
        ...question,
        // Only written questions have one, and only when filled in.
        ...(question.type === "DESCRIPTIVE" && plainText(referenceAnswer) ? { referenceAnswer } : {}),
      })),
    };
    setInviting({
      exam: { title: payload.title, durationMinutes, examDate: payload.examDate, published },
      payload,
    });
  };

  // Saves the submitted exam; called by the modal before sending (or alone).
  const saveSubmitted = async () => {
    const exam = await post<{ id: string }>("/admin/exams", inviting!.payload);
    resetForm();
    void refresh();
    return exam.id;
  };

  const stats = exams.response?.stats;

  return (
    <AdminGate loading={loading} user={user}>
      <div className="space-y-6 pb-12">
        <section className="relative overflow-hidden rounded-3xl bg-slate-950 px-7 py-8 text-white shadow-xl shadow-slate-200/60 sm:px-9">
          <div className="pointer-events-none absolute -right-12 -top-20 h-64 w-64 rounded-full bg-primary-500/20 blur-3xl" />
          <div className="relative flex flex-wrap items-center justify-between gap-5">
            <div>
              <p className="mb-2 text-xs font-bold uppercase tracking-[0.22em] text-primary-300">
                Recruitment Management / Assessments
              </p>
              <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
                Online Exams
              </h1>
              <p className="mt-2 text-sm text-slate-300">
                Build assessments, manage questions and invite candidates.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void refresh()}
              className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white hover:bg-white/20"
            >
              <RefreshCw size={16} className={exams.loading ? "animate-spin" : ""} /> Refresh data
            </button>
          </div>
        </section>

        <div className="grid gap-4 sm:grid-cols-3">
          {[
            { label: "Total exams", value: stats?.total, Icon: BookOpen },
            { label: "Published exams", value: stats?.published, Icon: CheckCircle2 },
            { label: "Candidate applications", value: applicationCount, Icon: FileQuestion },
          ].map(({ label, value, Icon }) => (
            <div
              key={label}
              className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div>
                <p className="text-sm text-slate-500">{label}</p>
                <p className="mt-2 text-3xl font-bold text-slate-900">
                  {value ?? "—"}
                </p>
              </div>
              <span className="rounded-xl bg-primary-50 p-3 text-primary-600">
                <Icon size={21} />
              </span>
            </div>
          ))}
        </div>

        <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-100 px-6 py-5 sm:px-7">
            <h2 className="text-lg font-bold text-slate-900">
              Create online exam
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Create MCQ and descriptive questions, then choose which candidates to invite.
            </p>
          </div>
          <div className="space-y-6 p-6 sm:p-7">
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
              <label className="md:col-span-2">
                <span className={caption}>Exam title</span>
                <input
                  className={field}
                  value={title}
                  maxLength={200}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Frontend Developer Assessment"
                />
              </label>
              <label>
                <span className={caption}>Duration (minutes)</span>
                <input
                  type="number"
                  min={1}
                  max={240}
                  className={field}
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(Number(e.target.value))}
                />
              </label>
              <label>
                <span className={caption}>Pass mark (points)</span>
                <input
                  type="number"
                  min={0}
                  className={field}
                  value={passMark}
                  onChange={(e) => setPassMark(Number(e.target.value))}
                />
              </label>
              <label>
                <span className={caption}>Exam starts at (optional)</span>
                <input
                  type="datetime-local"
                  className={field}
                  value={examDate}
                  onChange={(e) => setExamDate(e.target.value)}
                />
                <span className="mt-1 block text-xs text-slate-500">Candidates can&apos;t start before this time.</span>
              </label>
              <label>
                <span className={caption}>Last time to start (optional)</span>
                <input
                  type="datetime-local"
                  className={field}
                  value={entryClosesAt}
                  min={examDate || undefined}
                  onChange={(e) => setEntryClosesAt(e.target.value)}
                />
                <span className="mt-1 block text-xs text-slate-500">Entry closes after this. Empty: links stay open 7 days.</span>
              </label>
              <label className="md:col-span-2">
                <span className={caption}>Instructions for candidates (optional)</span>
                <textarea
                  rows={2}
                  maxLength={5000}
                  className={`${field} resize-y`}
                  value={instructions}
                  onChange={(e) => setInstructions(e.target.value)}
                  placeholder="Shown in the invitation email, e.g. use a laptop, allowed materials..."
                />
              </label>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 px-4 py-3">
              <div className="text-sm text-slate-600">
                <span className="font-bold text-slate-900">
                  {questions.length}
                </span>{" "}
                questions <span className="mx-2 text-slate-300">|</span>{" "}
                <span className="font-bold text-slate-900">{totalMarks}</span>{" "}
                total marks
              </div>
              <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={published}
                  onChange={(e) => setPublished(e.target.checked)}
                  className="h-4 w-4 accent-primary-600"
                />{" "}
                Publish immediately
              </label>
            </div>
            <div className="space-y-5">
              {questions.map((q, index) => (
                <article
                  key={q.id}
                  className="overflow-hidden rounded-2xl border border-slate-200"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50 px-5 py-4">
                    <div className="flex items-center gap-3">
                      <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary-100 text-sm font-bold text-primary-700">
                        {index + 1}
                      </span>
                      <div>
                        <h3 className="font-bold text-slate-900">
                          Question {index + 1}
                        </h3>
                        <p className="text-xs text-slate-500">
                          {q.type === "MCQ"
                            ? "Multiple choice"
                            : "Descriptive answer"}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={questions.length === 1}
                      onClick={() =>
                        setQuestions((previous) =>
                          previous.filter((item) => item.id !== q.id),
                        )
                      }
                      className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-30"
                    >
                      <Trash2 size={16} /> Remove
                    </button>
                  </div>
                  <div className="space-y-5 p-5">
                    <div>
                      <span className={caption}>Question text</span>
                      <ExamRichTextEditor
                        value={q.prompt}
                        onChange={(prompt) => updateQuestion(q.id, { prompt })}
                      />
                    </div>
                    <div className="grid gap-4 md:grid-cols-2">
                      <label>
                        <span className={caption}>Question type</span>
                        <select
                          className={field}
                          value={q.type}
                          onChange={(e) =>
                            updateQuestion(q.id, {
                              type: e.target.value as Question["type"],
                            })
                          }
                        >
                          <option value="MCQ">Multiple Choice (MCQ)</option>
                          <option value="DESCRIPTIVE">Descriptive</option>
                        </select>
                      </label>
                      <label>
                        <span className={caption}>Marks</span>
                        <input
                          type="number"
                          min={1}
                          className={field}
                          value={q.marks}
                          onChange={(e) =>
                            updateQuestion(q.id, {
                              marks: Number(e.target.value),
                            })
                          }
                        />
                      </label>
                    </div>
                    {q.type === "MCQ" ? (
                      <div className="space-y-3">
                        <span className={caption}>
                          Answer options — select the correct answer
                        </span>
                        <div className="grid gap-3 md:grid-cols-2">
                          {q.options.map((option, optionIndex) => (
                            <label
                              key={optionIndex}
                              className={`flex items-center gap-3 rounded-xl border p-3 ${q.correctOption === optionIndex ? "border-primary-300 bg-primary-50/60" : "border-slate-200"}`}
                            >
                              <input
                                type="radio"
                                name={`correct-${q.id}`}
                                checked={q.correctOption === optionIndex}
                                onChange={() =>
                                  updateQuestion(q.id, {
                                    correctOption: optionIndex,
                                  })
                                }
                                className="h-4 w-4 accent-primary-600"
                              />
                              <span className="text-xs font-bold text-slate-500">
                                {String.fromCharCode(65 + optionIndex)}
                              </span>
                              <input
                                className="min-w-0 flex-1 bg-transparent text-sm outline-none"
                                placeholder={`Option ${optionIndex + 1}`}
                                value={option}
                                onChange={(e) =>
                                  updateQuestion(q.id, {
                                    options: q.options.map((value, i) =>
                                      i === optionIndex
                                        ? e.target.value
                                        : value,
                                    ),
                                  })
                                }
                              />
                            </label>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-4">
                        <div>
                          <span className={caption}>Evaluation rubric</span>
                          <ExamRichTextEditor
                            value={q.rubric}
                            onChange={(rubric) =>
                              updateQuestion(q.id, { rubric })
                            }
                            placeholder="Describe grading criteria..."
                          />
                        </div>
                        <div>
                          <span className={caption}>
                            Reference answer{" "}
                            <span className="font-medium normal-case tracking-normal text-slate-400">
                              (optional · helps AI evaluation)
                            </span>
                          </span>
                          <ExamRichTextEditor
                            value={q.referenceAnswer}
                            onChange={(referenceAnswer) =>
                              updateQuestion(q.id, { referenceAnswer })
                            }
                            placeholder="A model answer that would earn full marks..."
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </article>
              ))}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-5">
              <button
                type="button"
                className={secondary}
                onClick={() =>
                  setQuestions((previous) => [...previous, newQuestion()])
                }
              >
                <Plus size={16} /> Add question
              </button>
              <button type="button" className={primary} onClick={submit}>
                <Send size={17} /> Submit
              </button>
            </div>
          </div>
        </section>

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 p-6">
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Exam directory & invitations
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                Search exams, invite candidates and follow invitation delivery.
              </p>
            </div>
            <span className="rounded-lg bg-primary-50 px-3 py-1.5 text-xs font-bold text-primary-700">
              {exams.total} exams
            </span>
          </div>
          <div className="grid gap-3 border-b border-slate-100 px-6 py-4 md:grid-cols-[1fr_190px_190px]">
            <div className="relative">
              <Search
                size={17}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className={`${field} pl-10`}
                placeholder="Search exam title..."
              />
            </div>
            <select
              aria-label="Filter by status"
              className={field}
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              <option value="ALL">All statuses</option>
              <option value="PUBLISHED">Published</option>
              <option value="DRAFT">Draft</option>
            </select>
            <select
              aria-label="Sort exams"
              className={field}
              value={sort}
              onChange={(e) => setSort(e.target.value)}
            >
              {SORTS.map((s) => (
                <option key={s.value} value={s.value}>{s.label}</option>
              ))}
            </select>
          </div>
          {exams.error && (
            <p className="mx-6 mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{exams.error}</p>
          )}
          <div className="overflow-x-auto">
            <table className={`w-full min-w-[900px] text-left text-sm ${exams.loading ? "opacity-60" : ""}`}>
              <thead className="bg-slate-50 text-xs font-bold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-6 py-4">Exam</th>
                  <th className="px-5 py-4">Schedule</th>
                  <th className="px-5 py-4 text-center">Status</th>
                  <th className="px-5 py-4">Invitations</th>
                  <th className="px-6 py-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {exams.items.map((exam) => (
                  <tr key={exam.id} className="hover:bg-slate-50/70">
                    <td className="px-6 py-4">
                      <p className="font-bold text-slate-900">{exam.title}</p>
                      <p className="mt-1 text-xs text-slate-500">
                        {exam._count.questions} questions · {exam.totalMarks} marks · pass mark {exam.passMark}
                      </p>
                    </td>
                    <td className="px-5 py-4 text-xs text-slate-600">
                      <span className="flex items-center gap-1 whitespace-nowrap">
                        <Clock3 size={14} /> {exam.durationMinutes} min
                      </span>
                      <span className="mt-1 flex items-center gap-1 whitespace-nowrap">
                        <CalendarClock size={14} />
                        {exam.examDate ? `Starts ${shortDate(exam.examDate)}` : "Starts any time"}
                      </span>
                      {exam.entryClosesAt && (
                        <span className="mt-1 block whitespace-nowrap pl-[18px] text-slate-500">Entry until {shortDate(exam.entryClosesAt)}</span>
                      )}
                    </td>
                    <td className="px-5 py-4 text-center">
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-bold ${exam.published ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}
                      >
                        {exam.published ? "Published" : "Draft"}
                      </span>
                    </td>
                    <td className="px-5 py-4">
                      <div className="flex flex-wrap gap-1.5 text-xs font-semibold">
                        <span className="whitespace-nowrap rounded-lg bg-emerald-50 px-2 py-1 text-emerald-700">{exam.invitations.SENT} sent</span>
                        {exam.invitations.PENDING > 0 && (
                          <span className="whitespace-nowrap rounded-lg bg-amber-50 px-2 py-1 text-amber-700">{exam.invitations.PENDING} sending</span>
                        )}
                        {exam.invitations.FAILED > 0 && (
                          <span className="whitespace-nowrap rounded-lg bg-rose-50 px-2 py-1 text-rose-700">{exam.invitations.FAILED} failed</span>
                        )}
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setPreviewId(exam.id)}
                          title="Preview questions"
                          aria-label={`Preview questions of ${exam.title}`}
                          className={`${iconButton} bg-slate-100 text-slate-700 hover:bg-slate-200`}
                        >
                          <Eye size={17} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setSecurityExam({ id: exam.id, title: exam.title })}
                          title="Exam security"
                          aria-label={`Security settings of ${exam.title}`}
                          className={`${iconButton} bg-emerald-50 text-emerald-700 hover:bg-emerald-100`}
                        >
                          <ShieldCheck size={17} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setScheduleExam(exam)}
                          title="Exam schedule"
                          aria-label={`Schedule of ${exam.title}`}
                          className={`${iconButton} bg-sky-50 text-sky-700 hover:bg-sky-100`}
                        >
                          <CalendarClock size={17} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setHistory({ id: exam.id, title: exam.title })}
                          title="Invitation history"
                          aria-label={`Invitation history of ${exam.title}`}
                          className={`${iconButton} bg-amber-50 text-amber-700 hover:bg-amber-100`}
                        >
                          <History size={17} />
                        </button>
                        <button
                          type="button"
                          title="Invite candidates"
                          aria-label={`Invite candidates to ${exam.title}`}
                          onClick={() =>
                            setInviting({
                              exam: {
                                id: exam.id,
                                title: exam.title,
                                durationMinutes: exam.durationMinutes,
                                examDate: exam.examDate,
                                published: exam.published,
                              },
                            })
                          }
                          className={`${iconButton} bg-primary-50 text-primary-700 hover:bg-primary-100`}
                        >
                          <Send size={17} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!exams.loading && !exams.items.length && (
              <div className="px-6 py-12 text-center text-sm text-slate-500">
                No exams match your filters.
              </div>
            )}
          </div>
          <Pagination
            page={exams.page}
            pageSize={exams.pageSize}
            total={exams.total}
            onPageChange={exams.setPage}
            onPageSizeChange={exams.setPageSize}
            loading={exams.loading}
            label="exams"
          />
        </section>
      </div>

      {inviting && (
        <InviteCandidatesModal
          exam={inviting.exam}
          saveExam={inviting.payload ? saveSubmitted : undefined}
          onClose={() => setInviting(null)}
          onDone={() => void refresh()}
        />
      )}

      {securityExam && <ExamSecurityModal exam={securityExam} onClose={() => setSecurityExam(null)} />}
      {scheduleExam && (
        <ExamScheduleModal exam={scheduleExam} onClose={() => setScheduleExam(null)} onSaved={() => void exams.refresh()} />
      )}

      {previewId && (
        <ExamPreviewModal examId={previewId} onClose={() => setPreviewId(null)} />
      )}

      {history && (
        <InvitationHistoryModal
          exam={history}
          onClose={() => setHistory(null)}
          onChanged={() => void exams.refresh()}
        />
      )}
    </AdminGate>
  );
}
