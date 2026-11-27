"use client";

import { useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import { post } from "@/lib/api";
import { useAdminData } from "@/components/admin/useAdminData";
import { useAction } from "@/components/admin/useAction";
import AdminGate from "@/components/admin/AdminGate";
import ExamRichTextEditor from "@/components/admin/ExamRichTextEditor";
import {
  BookOpen,
  CheckCircle2,
  Clock3,
  FileQuestion,
  Plus,
  RefreshCw,
  Search,
  Send,
  Trash2,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";

type Question = {
  id: string;
  prompt: string;
  type: "MCQ" | "DESCRIPTIVE";
  options: string[];
  correctOption: number;
  marks: number;
  rubric: string;
};
type Exam = {
  id: string;
  title: string;
  durationMinutes: number;
  passMark?: number;
  published?: boolean;
  questions?: unknown[];
};
type Application = {
  id: string;
  user?: { name?: string; email?: string };
  job?: { title?: string };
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
});
const plainText = (html: string) =>
  html
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .trim();
const field =
  "w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100";
const caption =
  "mb-2 block text-xs font-bold uppercase tracking-wide text-slate-600";
const primary =
  "inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50";
const secondary =
  "inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-40";

export default function Page() {
  const { data, user, loading, refresh } = useAdminData([
    "exams",
    "applications",
  ]);
  const action = useAction(refresh);
  const exams = (data.exams || []) as Exam[];
  const applications = (data.applications || []) as Application[];
  const [title, setTitle] = useState("");
  const [durationMinutes, setDurationMinutes] = useState(30);
  const [passMark, setPassMark] = useState(50);
  const [published, setPublished] = useState(true);
  const [questions, setQuestions] = useState<Question[]>(() => [newQuestion()]);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("ALL");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [selectedApplications, setSelectedApplications] = useState<
    Record<string, string>
  >({});
  const [saving, setSaving] = useState(false);
  const [invitingId, setInvitingId] = useState<string | null>(null);

  const updateQuestion = (id: string, changes: Partial<Question>) =>
    setQuestions((previous) =>
      previous.map((q) => (q.id === id ? { ...q, ...changes } : q)),
    );
  const totalMarks = questions.reduce(
    (sum, q) => sum + Number(q.marks || 0),
    0,
  );
  const filtered = useMemo(
    () =>
      exams.filter(
        (exam) =>
          exam.title.toLowerCase().includes(search.trim().toLowerCase()) &&
          (status === "ALL" ||
            (status === "PUBLISHED"
              ? exam.published !== false
              : exam.published === false)),
      ),
    [exams, search, status],
  );
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginated = filtered.slice(
    (safePage - 1) * pageSize,
    safePage * pageSize,
  );
  useEffect(() => {
    setPage(1);
  }, [search, status, pageSize]);

  const createExam = async () => {
    if (!title.trim()) return toast.error("Enter an exam title");
    if (!Number.isFinite(durationMinutes) || durationMinutes < 1)
      return toast.error("Duration must be at least 1 minute");
    if (!Number.isFinite(passMark) || passMark < 0 || passMark > totalMarks)
      return toast.error(
        "Pass mark must be between 0 and total question marks",
      );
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
    setSaving(true);
    try {
      await post("/admin/exams", {
        title: title.trim(),
        durationMinutes,
        passMark,
        published,
        questions: questions.map(({ id, ...question }) => question),
      });
      toast.success("Exam created");
      setTitle("");
      setDurationMinutes(30);
      setPassMark(50);
      setPublished(true);
      setQuestions([newQuestion()]);
      await refresh();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Unable to create exam",
      );
    } finally {
      setSaving(false);
    }
  };

  const sendInvitation = async (examId: string) => {
    const applicationId = selectedApplications[examId];
    if (!applicationId) return toast.error("Choose a candidate application");
    setInvitingId(examId);
    try {
      await post(`/admin/exams/${examId}/invite`, { applicationId });
      toast.success("Exam invitation sent");
      setSelectedApplications((previous) => ({ ...previous, [examId]: "" }));
      await refresh();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Unable to send invitation",
      );
    } finally {
      setInvitingId(null);
    }
  };

  return (
    <AdminGate loading={loading} user={user}>
      <div className="space-y-6 pb-12">
        <section className="relative overflow-hidden rounded-3xl bg-slate-950 px-7 py-8 text-white shadow-xl shadow-slate-200/60 sm:px-9">
          <div className="pointer-events-none absolute -right-12 -top-20 h-64 w-64 rounded-full bg-indigo-500/20 blur-3xl" />
          <div className="relative flex flex-wrap items-center justify-between gap-5">
            <div>
              <p className="mb-2 text-xs font-bold uppercase tracking-[0.22em] text-indigo-300">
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
              <RefreshCw size={16} /> Refresh data
            </button>
          </div>
        </section>

        <div className="grid gap-4 sm:grid-cols-3">
          {[
            { label: "Total exams", value: exams.length, Icon: BookOpen },
            {
              label: "Published exams",
              value: exams.filter((e) => e.published !== false).length,
              Icon: CheckCircle2,
            },
            {
              label: "Candidate applications",
              value: applications.length,
              Icon: FileQuestion,
            },
          ].map(({ label, value, Icon }) => (
            <div
              key={label}
              className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div>
                <p className="text-sm text-slate-500">{label}</p>
                <p className="mt-2 text-3xl font-bold text-slate-900">
                  {value}
                </p>
              </div>
              <span className="rounded-xl bg-indigo-50 p-3 text-indigo-600">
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
              Create MCQ and descriptive questions with formatted content.
            </p>
          </div>
          <div className="space-y-6 p-6 sm:p-7">
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
              <label className="md:col-span-2">
                <span className={caption}>Exam title</span>
                <input
                  className={field}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Frontend Developer Assessment"
                />
              </label>
              <label>
                <span className={caption}>Duration (minutes)</span>
                <input
                  type="number"
                  min={1}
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
                  className="h-4 w-4 accent-indigo-600"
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
                      <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-100 text-sm font-bold text-indigo-700">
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
                              className={`flex items-center gap-3 rounded-xl border p-3 ${q.correctOption === optionIndex ? "border-indigo-300 bg-indigo-50/60" : "border-slate-200"}`}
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
                                className="h-4 w-4 accent-indigo-600"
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
              <button
                type="button"
                className={primary}
                disabled={saving}
                onClick={() => void createExam()}
              >
                <BookOpen size={17} /> {saving ? "Creating..." : "Create exam"}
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
                Search exams and invite candidates to assessments.
              </p>
            </div>
            <span className="rounded-lg bg-indigo-50 px-3 py-1.5 text-xs font-bold text-indigo-700">
              {filtered.length} exams
            </span>
          </div>
          <div className="grid gap-3 border-b border-slate-100 px-6 py-4 md:grid-cols-[1fr_190px]">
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
              className={field}
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              <option value="ALL">All statuses</option>
              <option value="PUBLISHED">Published</option>
              <option value="DRAFT">Draft</option>
            </select>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[850px] text-left text-sm">
              <thead className="bg-slate-50 text-xs font-bold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-6 py-4">Exam</th>
                  <th className="px-5 py-4 text-center">Duration</th>
                  <th className="px-5 py-4 text-center">Status</th>
                  <th className="px-5 py-4">Candidate application</th>
                  <th className="px-6 py-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paginated.map((exam) => (
                  <tr key={exam.id} className="hover:bg-slate-50/70">
                    <td className="px-6 py-4">
                      <p className="font-bold text-slate-900">{exam.title}</p>
                      <p className="mt-1 text-xs text-slate-500">
                        Pass mark: {exam.passMark ?? "—"}
                      </p>
                    </td>
                    <td className="px-5 py-4 text-center text-slate-600">
                      <span className="inline-flex items-center gap-1">
                        <Clock3 size={14} />
                        {exam.durationMinutes} min
                      </span>
                    </td>
                    <td className="px-5 py-4 text-center">
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-bold ${exam.published === false ? "bg-amber-50 text-amber-700" : "bg-emerald-50 text-emerald-700"}`}
                      >
                        {exam.published === false ? "Draft" : "Published"}
                      </span>
                    </td>
                    <td className="px-5 py-4">
                      <select
                        aria-label={`Candidate for ${exam.title}`}
                        value={selectedApplications[exam.id] || ""}
                        onChange={(e) =>
                          setSelectedApplications((previous) => ({
                            ...previous,
                            [exam.id]: e.target.value,
                          }))
                        }
                        className={`${field} max-w-[330px]`}
                      >
                        <option value="">Choose candidate application</option>
                        {applications.map((app) => (
                          <option key={app.id} value={app.id}>
                            {app.user?.name || app.user?.email || "Candidate"} —{" "}
                            {app.job?.title || "Job"}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-6 py-4 text-right">
                      <button
                        type="button"
                        disabled={
                          invitingId === exam.id ||
                          !selectedApplications[exam.id]
                        }
                        onClick={() => void sendInvitation(exam.id)}
                        className={primary}
                      >
                        <Send size={15} />{" "}
                        {invitingId === exam.id ? "Sending..." : "Invite"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!filtered.length && (
              <div className="px-6 py-12 text-center text-sm text-slate-500">
                No exams match your filters.
              </div>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/50 px-6 py-4">
            <p className="text-xs text-slate-500">
              Showing {filtered.length ? (safePage - 1) * pageSize + 1 : 0}–
              {Math.min(safePage * pageSize, filtered.length)} of{" "}
              {filtered.length}
            </p>
            <div className="flex items-center gap-2">
              <label
                className="text-xs text-slate-500"
                htmlFor="exam-page-size"
              >
                Rows
              </label>
              <select
                id="exam-page-size"
                value={pageSize}
                onChange={(e) => setPageSize(Number(e.target.value))}
                className="rounded-lg border border-slate-200 bg-white px-2 py-2 text-sm"
              >
                {[5, 10, 20, 50].map((size) => (
                  <option key={size} value={size}>
                    {size}
                  </option>
                ))}
              </select>
              <button
                type="button"
                aria-label="Previous page"
                disabled={safePage === 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className={secondary}
              >
                <ChevronLeft size={16} />
              </button>
              <span className="px-2 text-xs text-slate-600">
                Page {safePage} of {totalPages}
              </span>
              <button
                type="button"
                aria-label="Next page"
                disabled={safePage === totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className={secondary}
              >
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
        </section>
      </div>
    </AdminGate>
  );
}
