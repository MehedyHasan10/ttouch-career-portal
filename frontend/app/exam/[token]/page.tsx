
"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { useParams, useRouter } from "next/navigation";
import { request } from "@/lib/api";
import toast from "react-hot-toast";
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  FileText,
  Send,
  ShieldAlert,
  Save,
} from "lucide-react";

type Answer = {
  selectedOption?: number;
  textAnswer?: string;
};

type Question = {
  id: string;
  prompt: string;
  type: string;
  marks: number;
  options?: string[];
};

type ExamData = {
  title: string;
  startedAt: string;
  durationMinutes: number;
  questions: Question[];
};

type SavedAnswer = {
  questionId: string;
  selectedOption?: number | null;
  textAnswer?: string | null;
};

type ActivityEvent = {
  type: string;
  at: string;
  hidden?: boolean;
};

const AUTOSAVE_INTERVAL = 12000;

export default function Exam() {
  const params = useParams();
  const router = useRouter();

  const token = params.token as string;

  const [exam, setExam] = useState<ExamData | null>(null);
  const [answers, setAnswers] = useState<Record<string, Answer>>({});
  const [remaining, setRemaining] = useState(0);
  const [currentQuestion, setCurrentQuestion] = useState(0);

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveStatus, setSaveStatus] = useState<
    "idle" | "saved" | "error"
  >("idle");
  const [showSubmitConfirm, setShowSubmitConfirm] = useState(false);
  const [loadError, setLoadError] = useState("");

  const activityRef = useRef<ActivityEvent[]>([]);
  const answersRef = useRef<Record<string, Answer>>({});
  const deadlineRef = useRef<number | null>(null);
  const submittingRef = useRef(false);
  const saveInFlightRef = useRef(false);
  const hasChangesRef = useRef(false);

  const updateAnswers = useCallback(
    (questionId: string, answer: Answer) => {
      answersRef.current = {
        ...answersRef.current,
        [questionId]: answer,
      };

      setAnswers(answersRef.current);
      hasChangesRef.current = true;
      setSaveStatus("idle");
    },
    []
  );

  useEffect(() => {
    let active = true;

    async function loadExam() {
      try {
        setLoading(true);
        setLoadError("");

        const data = await request<ExamData>(
          `/exam/${encodeURIComponent(token)}`
        );

        if (!active) return;

        const deadline =
          new Date(data.startedAt).getTime() +
          data.durationMinutes * 60 * 1000;

        if (!Number.isFinite(deadline)) {
          throw new Error("Invalid exam timing information");
        }

        deadlineRef.current = deadline;
        setExam(data);
        setRemaining(
          Math.max(0, Math.ceil((deadline - Date.now()) / 1000))
        );

        try {
          const saved = await request<SavedAnswer[]>(
            `/exam/${encodeURIComponent(token)}/saved`
          );

          if (!active) return;

          const restored: Record<string, Answer> = {};

          for (const item of saved) {
            restored[item.questionId] = {
              selectedOption: item.selectedOption ?? undefined,
              textAnswer: item.textAnswer ?? undefined,
            };
          }

          answersRef.current = restored;
          setAnswers(restored);
          hasChangesRef.current = false;
          setSaveStatus("saved");
        } catch {
          if (active) {
            toast.error("Saved answers could not be restored");
          }
        }
      } catch (error) {
        if (!active) return;

        const message =
          error instanceof Error
            ? error.message
            : "Unable to load examination";

        setLoadError(message);
        toast.error(message);
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadExam();

    return () => {
      active = false;
    };
  }, [token]);

  useEffect(() => {
    if (!exam) return;

    const record = (
      type: string,
      extra?: Partial<ActivityEvent>
    ) => {
      activityRef.current.push({
        type,
        at: new Date().toISOString(),
        ...extra,
      });
    };

    const onVisibilityChange = () => {
      record("visibility_change", {
        hidden: document.hidden,
      });
    };

    const onBlur = () => {
      record("window_blur");
    };

    const onBlockedAction = (event: Event) => {
      event.preventDefault();
      record("blocked_copy_or_context");
    };

    document.addEventListener(
      "visibilitychange",
      onVisibilityChange
    );
    window.addEventListener("blur", onBlur);
    document.addEventListener("copy", onBlockedAction);
    document.addEventListener("cut", onBlockedAction);
    document.addEventListener("contextmenu", onBlockedAction);

    return () => {
      document.removeEventListener(
        "visibilitychange",
        onVisibilityChange
      );
      window.removeEventListener("blur", onBlur);
      document.removeEventListener("copy", onBlockedAction);
      document.removeEventListener("cut", onBlockedAction);
      document.removeEventListener(
        "contextmenu",
        onBlockedAction
      );
    };
  }, [exam]);

  const buildAnswerPayload = useCallback(
    (data: ExamData) =>
      data.questions.map((question) => ({
        questionId: question.id,
        ...answersRef.current[question.id],
      })),
    []
  );

  const autosave = useCallback(async () => {
    if (
      !exam ||
      !hasChangesRef.current ||
      submittingRef.current ||
      saveInFlightRef.current
    ) {
      return;
    }

    saveInFlightRef.current = true;
    setSaving(true);

    const snapshot = answersRef.current;

    try {
      await request(
        `/exam/${encodeURIComponent(token)}/autosave`,
        {
          method: "PUT",
          body: JSON.stringify({
            answers: buildAnswerPayload(exam),
            activityLog: activityRef.current.slice(-500),
          }),
        }
      );

      if (answersRef.current === snapshot) {
        hasChangesRef.current = false;
        setSaveStatus("saved");
      }
    } catch {
      setSaveStatus("error");
    } finally {
      saveInFlightRef.current = false;
      setSaving(false);
    }
  }, [exam, token, buildAnswerPayload]);

  useEffect(() => {
    if (!exam) return;

    const timer = window.setInterval(() => {
      void autosave();
    }, AUTOSAVE_INTERVAL);

    return () => window.clearInterval(timer);
  }, [exam, autosave]);

  useEffect(() => {
    if (!exam || deadlineRef.current === null) return;

    const updateTime = () => {
      const seconds = Math.max(
        0,
        Math.ceil(
          (deadlineRef.current! - Date.now()) / 1000
        )
      );

      setRemaining(seconds);
    };

    updateTime();

    const timer = window.setInterval(updateTime, 1000);

    return () => window.clearInterval(timer);
  }, [exam]);

  async function submitExam() {
    if (!exam || submittingRef.current) return;

    submittingRef.current = true;
    setBusy(true);
    setShowSubmitConfirm(false);

    try {
      await request(
        `/exam/${encodeURIComponent(token)}/submit`,
        {
          method: "POST",
          body: JSON.stringify({
            answers: buildAnswerPayload(exam),
            activityLog: activityRef.current,
          }),
        }
      );

      toast.success("Exam submitted successfully");
      router.replace("/dashboard");
    } catch (error) {
      submittingRef.current = false;

      toast.error(
        error instanceof Error
          ? error.message
          : "Unable to submit examination"
      );
    } finally {
      setBusy(false);
    }
  }

  const questions = exam?.questions ?? [];
  const question = questions[currentQuestion];

  const answeredCount = questions.filter((q) => {
    const answer = answers[q.id];

    if (!answer) return false;

    if (q.type === "MCQ") {
      return answer.selectedOption !== undefined;
    }

    return Boolean(answer.textAnswer?.trim());
  }).length;

  const totalQuestions = questions.length;
  const unansweredCount = totalQuestions - answeredCount;

  const progress =
    totalQuestions > 0
      ? Math.round((answeredCount / totalQuestions) * 100)
      : 0;

  const minutes = Math.floor(remaining / 60);
  const seconds = remaining % 60;
  const expired = remaining <= 0;

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl space-y-5 py-10">
        <div className="h-32 animate-pulse rounded-2xl bg-slate-200" />
        <div className="h-80 animate-pulse rounded-2xl bg-slate-100" />
      </div>
    );
  }

  if (loadError || !exam) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-rose-200 bg-rose-50 p-8 text-center">
        <AlertCircle
          size={34}
          className="mx-auto text-rose-600"
        />
        <h1 className="mt-4 text-xl font-bold text-rose-900">
          Unable to open examination
        </h1>
        <p className="mt-3 text-sm text-rose-700">
          {loadError || "Exam information is unavailable."}
        </p>
      </div>
    );
  }

  return (
    <main className="mx-auto max-w-6xl space-y-6 pb-12">
      {/* EXAM HEADER */}
      <section className="sticky top-2 z-20 rounded-2xl border border-slate-200 bg-white p-5 shadow-lg md:p-6">
        <div className="flex flex-wrap items-center justify-between gap-5">
          <div>
            <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-indigo-700">
              <BookOpen size={15} />
              TTouch Online Assessment
            </div>

            <h1 className="text-xl font-bold text-slate-900 md:text-2xl">
              {exam.title}
            </h1>

            <p className="mt-2 text-xs text-slate-500">
              {totalQuestions} questions · {exam.durationMinutes} minutes
            </p>
          </div>

          <div
            className={`flex items-center gap-3 rounded-xl px-5 py-3 ${
              remaining <= 300
                ? "bg-rose-50 text-rose-700"
                : "bg-indigo-50 text-indigo-700"
            }`}
          >
            <Clock3 size={22} />
            <div>
              <p className="text-xs font-semibold">
                Time Remaining
              </p>

              <p className="text-2xl font-extrabold tabular-nums">
                {String(minutes).padStart(2, "0")}:
                {String(seconds).padStart(2, "0")}
              </p>
            </div>
          </div>
        </div>

        <div className="mt-5">
          <div className="mb-2 flex justify-between text-xs font-semibold text-slate-600">
            <span>
              {answeredCount} of {totalQuestions} answered
            </span>
            <span>{progress}%</span>
          </div>

          <div className="h-2 overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-indigo-600 transition-all"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
      </section>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_280px]">
        {/* QUESTION PANEL */}
        <div className="space-y-5">
          {expired && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 p-5"
            >
              <div className="flex items-center gap-2 font-bold text-rose-800">
                <AlertCircle size={19} />
                Exam time has expired
              </div>

              <p className="mt-2 text-sm text-rose-700">
                Your time has ended. Submit your current
                answers to complete the examination.
              </p>

              <button
                type="button"
                onClick={() => void submitExam()}
                disabled={busy}
                className="mt-4 rounded-xl bg-rose-700 px-5 py-3 text-sm font-bold text-white disabled:opacity-50"
              >
                {busy ? "Submitting..." : "Submit Exam"}
              </button>
            </div>
          )}

          {question && (
            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm md:p-8">
              <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
                <span className="rounded-full bg-indigo-50 px-4 py-2 text-xs font-bold text-indigo-700">
                  Question {currentQuestion + 1} of {totalQuestions}
                </span>

                <span className="text-sm font-semibold text-slate-500">
                  {question.marks} marks
                </span>
              </div>

              <h2 className="mb-7 whitespace-pre-wrap text-xl font-bold leading-8 text-slate-900">
                {question.prompt}
              </h2>

              {question.type === "MCQ" ? (
                <div className="space-y-3">
                  {(question.options ?? []).map(
                    (option, index) => {
                      const selected =
                        answers[question.id]?.selectedOption ===
                        index;

                      return (
                        <label
                          key={index}
                          className={`flex cursor-pointer items-center gap-4 rounded-xl border p-4 transition ${
                            selected
                              ? "border-indigo-500 bg-indigo-50"
                              : "border-slate-200 hover:border-indigo-300"
                          } ${
                            expired
                              ? "pointer-events-none opacity-70"
                              : ""
                          }`}
                        >
                          <input
                            type="radio"
                            name={question.id}
                            checked={selected}
                            disabled={expired || busy}
                            onChange={() =>
                              updateAnswers(question.id, {
                                selectedOption: index,
                              })
                            }
                            className="h-4 w-4 accent-indigo-700"
                          />

                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-xs font-bold text-slate-600">
                            {String.fromCharCode(65 + index)}
                          </span>

                          <span className="text-sm leading-6 text-slate-700">
                            {option}
                          </span>
                        </label>
                      );
                    }
                  )}
                </div>
              ) : (
                <textarea
                  rows={10}
                  value={
                    answers[question.id]?.textAnswer ?? ""
                  }
                  onChange={(event) =>
                    updateAnswers(question.id, {
                      textAnswer: event.target.value,
                    })
                  }
                  disabled={expired || busy}
                  placeholder="Write your answer here..."
                  className="w-full resize-y rounded-xl border border-slate-200 p-4 text-sm leading-7 text-slate-800 outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50 disabled:bg-slate-50"
                />
              )}

              <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-6">
                <button
                  type="button"
                  onClick={() =>
                    setCurrentQuestion((value) =>
                      Math.max(0, value - 1)
                    )
                  }
                  disabled={currentQuestion === 0}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-5 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                >
                  <ChevronLeft size={17} />
                  Previous
                </button>

                {currentQuestion < totalQuestions - 1 ? (
                  <button
                    type="button"
                    onClick={() =>
                      setCurrentQuestion((value) =>
                        Math.min(totalQuestions - 1, value + 1)
                      )
                    }
                    className="inline-flex items-center gap-2 rounded-xl bg-indigo-700 px-5 py-3 text-sm font-bold text-white hover:bg-indigo-800"
                  >
                    Next Question
                    <ChevronRight size={17} />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      setShowSubmitConfirm(true)
                    }
                    disabled={expired || busy}
                    className="inline-flex items-center gap-2 rounded-xl bg-indigo-700 px-5 py-3 text-sm font-bold text-white hover:bg-indigo-800 disabled:opacity-50"
                  >
                    <Send size={17} />
                    Finish Exam
                  </button>
                )}
              </div>
            </section>
          )}

          <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-500">
            <Save size={16} />
            {saving
              ? "Saving answers..."
              : saveStatus === "saved"
              ? "Your latest answers were saved."
              : saveStatus === "error"
              ? "Autosave failed. Your answers remain in this browser session."
              : "Answers autosave every 12 seconds."}
          </div>
        </div>

        {/* QUESTION NAVIGATION */}
        <aside className="space-y-5 lg:sticky lg:top-52">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h3 className="font-bold text-slate-900">
              Question Navigator
            </h3>

            <p className="mt-2 text-xs text-slate-500">
              Select a question to navigate.
            </p>

            <div className="mt-5 grid grid-cols-5 gap-2">
              {questions.map((item, index) => {
                const answer = answers[item.id];

                const answered =
                  item.type === "MCQ"
                    ? answer?.selectedOption !== undefined
                    : Boolean(answer?.textAnswer?.trim());

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() =>
                      setCurrentQuestion(index)
                    }
                    aria-label={`Go to question ${index + 1}`}
                    aria-current={
                      currentQuestion === index
                        ? "step"
                        : undefined
                    }
                    className={`flex h-10 items-center justify-center rounded-lg text-xs font-bold transition ${
                      currentQuestion === index
                        ? "bg-indigo-700 text-white"
                        : answered
                        ? "bg-emerald-100 text-emerald-700"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    {index + 1}
                  </button>
                );
              })}
            </div>

            <div className="mt-5 space-y-2 border-t border-slate-100 pt-4 text-xs text-slate-600">
              <div className="flex justify-between">
                <span>Answered</span>
                <strong className="text-emerald-700">
                  {answeredCount}
                </strong>
              </div>

              <div className="flex justify-between">
                <span>Unanswered</span>
                <strong>{unansweredCount}</strong>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void autosave()}
              disabled={
                saving ||
                busy ||
                expired ||
                !hasChangesRef.current
              }
              className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl border border-indigo-200 px-4 py-3 text-sm font-semibold text-indigo-700 hover:bg-indigo-50 disabled:opacity-50"
            >
              <Save size={17} />
              Save Answers
            </button>

            <button
              type="button"
              onClick={() =>
                setShowSubmitConfirm(true)
              }
              disabled={busy || expired}
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-700 px-4 py-3 text-sm font-bold text-white hover:bg-indigo-800 disabled:opacity-50"
            >
              <Send size={17} />
              Submit Exam
            </button>
          </div>

          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5">
            <div className="flex items-center gap-2 font-semibold text-amber-900">
              <ShieldAlert size={18} />
              Exam Monitoring
            </div>

            <p className="mt-3 text-xs leading-6 text-amber-800">
              Tab changes, window focus changes, and certain
              restricted browser actions are recorded during
              the examination.
            </p>

            <p className="mt-3 text-xs leading-6 text-amber-800">
              Browser restrictions cannot reliably prevent
              screenshots or external screen recording.
            </p>
          </div>
        </aside>
      </div>

      {/* SUBMIT CONFIRMATION */}
      {showSubmitConfirm && !expired && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
          role="presentation"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="submit-exam-title"
            className="w-full max-w-md rounded-2xl bg-white p-7 shadow-2xl"
          >
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700">
              <FileText size={24} />
            </div>

            <h2
              id="submit-exam-title"
              className="mt-5 text-xl font-bold text-slate-900"
            >
              Submit your examination?
            </h2>

            <p className="mt-3 text-sm leading-6 text-slate-600">
              You have answered {answeredCount} of{" "}
              {totalQuestions} questions.
              {unansweredCount > 0 &&
                ` ${unansweredCount} questions remain unanswered.`}
            </p>

            <p className="mt-3 text-sm text-slate-600">
              Once submitted, you may not be able to change
              your answers.
            </p>

            <div className="mt-7 flex gap-3">
              <button
                type="button"
                onClick={() =>
                  setShowSubmitConfirm(false)
                }
                disabled={busy}
                className="flex-1 rounded-xl border border-slate-200 px-4 py-3 text-sm font-semibold text-slate-700"
              >
                Continue Exam
              </button>

              <button
                type="button"
                onClick={() => void submitExam()}
                disabled={busy}
                className="flex-1 rounded-xl bg-indigo-700 px-4 py-3 text-sm font-bold text-white disabled:opacity-50"
              >
                {busy ? "Submitting..." : "Confirm Submit"}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
