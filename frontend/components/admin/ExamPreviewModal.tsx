"use client";

import { useEffect, useState } from "react";
import { CalendarClock, CheckCircle2, Clock3, Loader2, Target } from "lucide-react";
import { request } from "@/lib/api";
import Modal from "./Modal";

type Question = {
  id: string;
  prompt: string;
  type: "MCQ" | "DESCRIPTIVE";
  options: string[] | null;
  correctOption: number | null;
  rubric: string | null;
  referenceAnswer?: string | null;
  marks: number;
};

type ExamDetail = {
  id: string;
  title: string;
  durationMinutes: number;
  passMark: number;
  published: boolean;
  examDate: string | null;
  instructions: string | null;
  questions: Question[];
};

/** Read-only view of an exam's questions as an admin wrote them. */
export default function ExamPreviewModal({ examId, onClose }: { examId: string; onClose: () => void }) {
  const [exam, setExam] = useState<ExamDetail | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    request<ExamDetail>(`/admin/exams/${examId}`)
      .then(setExam)
      .catch((e) => setError(e instanceof Error ? e.message : "Unable to load the exam"));
  }, [examId]);

  const totalMarks = exam?.questions.reduce((sum, q) => sum + q.marks, 0) ?? 0;

  return (
    <Modal
      size="lg"
      title={exam ? exam.title : "Exam preview"}
      subtitle={
        exam && (
          <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="inline-flex items-center gap-1"><Clock3 size={14} /> {exam.durationMinutes} min</span>
            <span className="inline-flex items-center gap-1"><Target size={14} /> Pass mark {exam.passMark} / {totalMarks}</span>
            <span className="inline-flex items-center gap-1">
              <CalendarClock size={14} />
              {exam.examDate ? new Date(exam.examDate).toLocaleString() : "No fixed date"}
            </span>
            <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${exam.published ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>
              {exam.published ? "Published" : "Draft"}
            </span>
          </span>
        )
      }
      onClose={onClose}
    >
      {error ? (
        <p className="m-6 rounded-xl bg-rose-50 p-4 text-sm text-rose-700">{error}</p>
      ) : !exam ? (
        <p className="flex items-center gap-2 p-6 text-sm text-slate-500">
          <Loader2 size={16} className="animate-spin" /> Loading questions…
        </p>
      ) : (
        <div className="space-y-4 p-5 sm:p-6">
          {exam.instructions && (
            <div className="rounded-xl border border-primary-100 bg-primary-50/60 p-4 text-sm text-primary-900">
              <p className="mb-1 text-xs font-bold uppercase tracking-wide text-primary-700">Instructions</p>
              <p className="whitespace-pre-wrap">{exam.instructions}</p>
            </div>
          )}

          <p className="text-sm text-slate-500">
            {exam.questions.length} question{exam.questions.length === 1 ? "" : "s"} · {totalMarks} marks
          </p>

          {exam.questions.map((q, index) => (
            <article key={q.id} className="overflow-hidden rounded-2xl border border-slate-200">
              <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50 px-4 py-3">
                <span className="flex items-center gap-2.5">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary-100 text-xs font-bold text-primary-700">{index + 1}</span>
                  <span className="text-xs font-semibold text-slate-500">{q.type === "MCQ" ? "Multiple choice" : "Descriptive answer"}</span>
                </span>
                <span className="rounded-lg bg-white px-2 py-0.5 text-xs font-bold text-slate-700 ring-1 ring-slate-200">
                  {q.marks} mark{q.marks === 1 ? "" : "s"}
                </span>
              </header>
              <div className="space-y-3 p-4">
                {/* Question text is the HTML written in the admin's rich text editor. */}
                <div className="rich-content text-sm" dangerouslySetInnerHTML={{ __html: q.prompt }} />

                {q.type === "MCQ" ? (
                  <ul className="grid gap-2 sm:grid-cols-2">
                    {(q.options ?? []).map((option, i) => {
                      const correct = i === q.correctOption;
                      return (
                        <li
                          key={i}
                          className={`flex items-center gap-2.5 rounded-xl border px-3 py-2 text-sm ${correct ? "border-emerald-300 bg-emerald-50 text-emerald-900" : "border-slate-200 text-slate-700"}`}
                        >
                          <span className="text-xs font-bold text-slate-500">{String.fromCharCode(65 + i)}</span>
                          <span className="min-w-0 flex-1 break-words">{option}</span>
                          {correct && (
                            <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-emerald-700">
                              <CheckCircle2 size={14} /> Correct
                            </span>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <div className="space-y-2">
                    {q.rubric && (
                      <div className="rounded-xl bg-amber-50/70 p-3">
                        <p className="mb-1 text-xs font-bold uppercase tracking-wide text-amber-700">Evaluation rubric</p>
                        <div className="rich-content text-sm text-slate-700" dangerouslySetInnerHTML={{ __html: q.rubric }} />
                      </div>
                    )}
                    {q.referenceAnswer && (
                      <div className="rounded-xl bg-emerald-50/70 p-3">
                        <p className="mb-1 text-xs font-bold uppercase tracking-wide text-emerald-700">Reference answer</p>
                        <div className="rich-content text-sm text-slate-700" dangerouslySetInnerHTML={{ __html: q.referenceAnswer }} />
                      </div>
                    )}
                  </div>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </Modal>
  );
}
