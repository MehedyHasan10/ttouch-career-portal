"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import toast from "react-hot-toast";
import {
  AlertCircle,
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  EyeOff,
  FileText,
  Loader2,
  Maximize,
  MonitorSmartphone,
  Save,
  Send,
  ShieldCheck,
  Timer,
  WifiOff,
} from "lucide-react";
import { ApiError, LOGIN_NOTICE_KEY, request } from "@/lib/api";
import { sanitizeHtml } from "@/lib/sanitizeHtml";
import Watermark from "@/components/exam/Watermark";
import {
  enterFullscreen,
  exitFullscreen,
  fullscreenSupported,
  isTouchDevice,
  useExamGuards,
  type ExamPolicy,
  type GuardEvent,
} from "@/components/exam/useExamGuards";

type Info = {
  title: string;
  durationMinutes: number;
  questionCount: number;
  totalMarks: number;
  instructions: string | null;
  status: "NOT_STARTED" | "IN_PROGRESS" | "SUBMITTED";
  submitReason: "MANUAL" | "TIME_EXPIRED" | "VIOLATIONS" | null;
  remainingMs: number | null;
  violationCount: number;
  policy: ExamPolicy;
  device: { type: string; allowed: boolean };
  candidate: { name: string; email: string; reference: string };
  // Schedule: can't start before opensAt or after entryClosesAt.
  opensAt: string | null;
  entryClosesAt: string | null;
  serverTime: string;
};

/** "2d 03:15:20", "03:15:20" or "15:20". */
function formatCountdown(ms: number) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const days = Math.floor(total / 86400);
  const h = Math.floor((total % 86400) / 3600);
  const m = Math.floor((total % 3600) / 60);
  const sec = total % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  const clock = h || days ? `${pad(h)}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`;
  return days ? `${days}d ${clock}` : clock;
}

const scheduleTime = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

type Question = { id: string; prompt: string; type: "MCQ" | "DESCRIPTIVE"; options: string[] | null; marks: number };
type Answer = { selectedOption?: number | null; textAnswer?: string };
type StartResponse = {
  sessionId: string;
  remainingMs: number;
  violationCount: number;
  questions: Question[];
  answers: { questionId: string; selectedOption: number | null; textAnswer: string | null }[];
};
type Phase = "loading" | "intro" | "running" | "ended" | "replaced" | "error";
type EndReason = "MANUAL" | "TIME_EXPIRED" | "VIOLATIONS";

const HEARTBEAT_MS = 20_000;
const AUTOSAVE_DELAY_MS = 2_500;
const COUNTED: GuardEvent[] = ["TAB_HIDDEN", "WINDOW_BLUR", "FULLSCREEN_EXIT", "SCREENSHOT_KEY"];

const END_MESSAGES: Record<EndReason, { title: string; body: string }> = {
  MANUAL: { title: "Exam submitted", body: "Your answers were submitted successfully. Thank you!" },
  TIME_EXPIRED: { title: "Time is up", body: "Your time ran out, so your saved answers were submitted automatically." },
  VIOLATIONS: {
    title: "Exam submitted automatically",
    body: "Your exam was submitted because the number of allowed violations was exceeded. The recruitment team can see the activity report.",
  },
};

// Per-tab session id (survives refresh, not other tabs) and a local copy of
// unsaved answers (survives refresh and lost connections).
const sessionKey = (token: string) => `ttouch-exam-session:${token.slice(0, 24)}`;
const backupKey = (token: string) => `ttouch-exam-answers:${token.slice(0, 24)}`;

const storage = {
  get(store: Storage | undefined, key: string) {
    try {
      return store?.getItem(key) ?? null;
    } catch {
      return null;
    }
  },
  set(store: Storage | undefined, key: string, value: string) {
    try {
      store?.setItem(key, value);
    } catch {
      // Private mode or full storage: the server copy still applies.
    }
  },
  remove(store: Storage | undefined, key: string) {
    try {
      store?.removeItem(key);
    } catch {
      // Ignore.
    }
  },
};

const isAnswered = (q: Question, a?: Answer) =>
  q.type === "MCQ" ? a?.selectedOption !== undefined && a?.selectedOption !== null : Boolean(a?.textAnswer?.trim());

const formatClock = (ms: number) => {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `${h ? `${h}:` : ""}${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
};

export default function ExamPage() {
  const token = String(useParams().token);
  const [phase, setPhase] = useState<Phase>("loading");
  const [info, setInfo] = useState<Info | null>(null);
  const [error, setError] = useState("");
  const [endReason, setEndReason] = useState<EndReason>("MANUAL");
  const [agreed, setAgreed] = useState(false);
  const [starting, setStarting] = useState(false);
  // The server's clock (offset from this device's), so the countdown can't be
  // cheated by changing the device time. Ticks every second on the intro.
  const clockOffset = useRef(0);
  const [now, setNow] = useState(() => Date.now());

  const [questions, setQuestions] = useState<Question[]>([]);
  const [answers, setAnswers] = useState<Record<string, Answer>>({});
  // The exam has two pages: multiple choice, then written questions.
  const [part, setPart] = useState<"MCQ" | "WRITTEN">("MCQ");
  const [remaining, setRemaining] = useState(0);
  const [violations, setViolations] = useState(0);
  const [warning, setWarning] = useState<{ count: number } | null>(null);
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [online, setOnline] = useState(true);

  const sessionRef = useRef<string | null>(null);
  const deadlineRef = useRef(0); // performance.now() timestamp of the deadline
  const answersRef = useRef<Record<string, Answer>>({});
  const dirtyRef = useRef(false);
  const savingRef = useRef(false);
  const submittingRef = useRef(false);
  const pendingEvents = useRef<{ type: GuardEvent | "OFFLINE"; details?: Record<string, string | number | boolean> }[]>([]);
  const offlineSince = useRef<number | null>(null);
  const saveTimer = useRef<number | null>(null);
  const lastAutoSubmit = useRef(0);

  const policy = info?.policy ?? null;
  const running = phase === "running";
  const touch = useMemo(() => (typeof window === "undefined" ? false : isTouchDevice()), []);
  const canFullscreen = useMemo(() => (typeof window === "undefined" ? false : fullscreenSupported()), []);

  // --- Server calls ---------------------------------------------------------

  const examCall = useCallback(
    <T,>(path: string, init: RequestInit = {}) =>
      request<T>(`/exam/${encodeURIComponent(token)}${path}`, {
        ...init,
        headers: { ...(sessionRef.current ? { "x-exam-session": sessionRef.current } : {}), ...init.headers },
      }),
    [token],
  );

  const end = useCallback(
    (reason: EndReason) => {
      setEndReason(reason);
      setPhase("ended");
      setWarning(null);
      setConfirmSubmit(false);
      storage.remove(globalThis.localStorage, backupKey(token));
      storage.remove(globalThis.sessionStorage, sessionKey(token));
      void exitFullscreen();
    },
    [token],
  );

  /** Reacts to the API saying the exam ended or moved to another session. */
  const handleExamError = useCallback(
    async (err: unknown) => {
      if (!(err instanceof ApiError)) return false;
      if (err.code === "EXAM_SESSION_REPLACED") {
        setPhase("replaced");
        void exitFullscreen();
        return true;
      }
      if (err.code === "EXAM_ENDED") {
        try {
          const latest = await request<Info>(`/exam/${encodeURIComponent(token)}`);
          end(latest.submitReason ?? "MANUAL");
        } catch {
          end("MANUAL");
        }
        return true;
      }
      return false;
    },
    [end, token],
  );

  const loadInfo = useCallback(async () => {
    try {
      const data = await request<Info>(`/exam/${encodeURIComponent(token)}`);
      clockOffset.current = new Date(data.serverTime).getTime() - Date.now();
      setInfo(data);
      if (data.status === "SUBMITTED") end(data.submitReason ?? "MANUAL");
      else setPhase("intro");
    } catch (err) {
      // Signed out: sign in first, then come straight back to this exam.
      if (err instanceof ApiError && err.status === 401) {
        try {
          sessionStorage.setItem(LOGIN_NOTICE_KEY, "Please sign in to take your exam. You'll return to it right after signing in.");
        } catch {
          // The login page just won't show the reason.
        }
        window.location.replace(`/login?next=${encodeURIComponent(`/exam/${token}`)}`);
        return;
      }
      setError(err instanceof Error ? err.message : "Unable to open this exam");
      setPhase("error");
    }
  }, [end, token]);

  useEffect(() => {
    void loadInfo();
  }, [loadInfo]);

  useEffect(() => {
    if (phase !== "intro") return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [phase]);

  const syncClock = (remainingMs: number) => {
    const next = performance.now() + remainingMs;
    // Small differences are network latency, not drift.
    if (Math.abs(next - deadlineRef.current) > 2000) deadlineRef.current = next;
  };

  // --- Answers --------------------------------------------------------------

  const answerPayload = () =>
    questions
      .filter((q) => answersRef.current[q.id])
      .map((q) =>
        q.type === "MCQ"
          ? { questionId: q.id, selectedOption: answersRef.current[q.id]?.selectedOption ?? null }
          : { questionId: q.id, textAnswer: answersRef.current[q.id]?.textAnswer ?? "" },
      );

  const saveNow = useCallback(async () => {
    if (!dirtyRef.current || savingRef.current || submittingRef.current || !sessionRef.current) return;
    savingRef.current = true;
    setSaveState("saving");
    const snapshot = answersRef.current;
    try {
      const result = await examCall<{ remainingMs: number }>("/autosave", {
        method: "PUT",
        body: JSON.stringify({ answers: answerPayload() }),
      });
      syncClock(result.remainingMs);
      if (answersRef.current === snapshot) {
        dirtyRef.current = false;
        storage.remove(globalThis.localStorage, backupKey(token));
      }
      setSaveState("saved");
    } catch (err) {
      if (!(await handleExamError(err))) setSaveState("error");
    } finally {
      savingRef.current = false;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [examCall, handleExamError, token, questions]);

  function setAnswer(questionId: string, answer: Answer) {
    answersRef.current = { ...answersRef.current, [questionId]: answer };
    setAnswers(answersRef.current);
    dirtyRef.current = true;
    setSaveState("idle");
    storage.set(globalThis.localStorage, backupKey(token), JSON.stringify(answersRef.current));
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => void saveNow(), AUTOSAVE_DELAY_MS);
  }

  // --- Start / resume ---------------------------------------------------------

  async function start() {
    if (!info || starting) return;
    setStarting(true);
    // Full screen needs this click; ask before anything slow happens.
    if (info.policy.requireFullscreen) await enterFullscreen();
    try {
      const resumeSessionId = storage.get(globalThis.sessionStorage, sessionKey(token)) ?? undefined;
      const data = await request<StartResponse>(`/exam/${encodeURIComponent(token)}/start`, {
        method: "POST",
        body: JSON.stringify({ resumeSessionId }),
      });
      sessionRef.current = data.sessionId;
      storage.set(globalThis.sessionStorage, sessionKey(token), data.sessionId);

      const restored: Record<string, Answer> = {};
      for (const a of data.answers)
        restored[a.questionId] = { selectedOption: a.selectedOption ?? undefined, textAnswer: a.textAnswer ?? undefined };
      // Answers typed while offline (or before a refresh) win over the server copy.
      const backup = storage.get(globalThis.localStorage, backupKey(token));
      let hadBackup = false;
      if (backup) {
        try {
          Object.assign(restored, JSON.parse(backup));
          hadBackup = true;
        } catch {
          storage.remove(globalThis.localStorage, backupKey(token));
        }
      }

      answersRef.current = restored;
      setAnswers(restored);
      setQuestions(data.questions);
      setViolations(data.violationCount);
      deadlineRef.current = performance.now() + data.remainingMs;
      setRemaining(data.remainingMs);
      dirtyRef.current = hadBackup;
      setSaveState(hadBackup ? "idle" : "saved");
      setPhase("running");
      if (data.violationCount > (info.violationCount ?? 0))
        setWarning({ count: data.violationCount }); // opened while another session was active
    } catch (err) {
      if (!(await handleExamError(err))) {
        toast.error(err instanceof Error ? err.message : "Unable to start the exam");
        void exitFullscreen();
      }
    } finally {
      setStarting(false);
    }
  }

  // --- Submission -------------------------------------------------------------

  const submit = useCallback(
    async (automatic: boolean) => {
      if (submittingRef.current) return;
      submittingRef.current = true;
      setSubmitting(true);
      setConfirmSubmit(false);
      try {
        const result = await examCall<{ late: boolean }>("/submit", {
          method: "POST",
          body: JSON.stringify({ answers: answerPayload() }),
        });
        end(result.late || automatic ? "TIME_EXPIRED" : "MANUAL");
      } catch (err) {
        submittingRef.current = false;
        setSubmitting(false);
        if (await handleExamError(err)) return;
        toast.error(
          navigator.onLine ? (err instanceof Error ? err.message : "Unable to submit") : "You're offline. We'll submit as soon as you reconnect.",
        );
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [end, examCall, handleExamError, questions],
  );

  // --- Violations ---------------------------------------------------------------

  const sendEvent = useCallback(
    async (type: GuardEvent | "OFFLINE", details?: Record<string, string | number | boolean>) => {
      try {
        const result = await examCall<{ violationCount: number; autoSubmitted: boolean }>("/violations", {
          method: "POST",
          body: JSON.stringify({ type, details }),
        });
        if (result.autoSubmitted) return end("VIOLATIONS");
        setViolations((previous) => {
          if (result.violationCount > previous && COUNTED.includes(type as GuardEvent))
            setWarning({ count: result.violationCount });
          return result.violationCount;
        });
      } catch (err) {
        if (await handleExamError(err)) return;
        // Offline: report once the connection is back.
        pendingEvents.current.push({ type, details });
      }
    },
    [end, examCall, handleExamError],
  );

  const guards = useExamGuards({
    active: running,
    policy,
    onEvent: (type, details) => void sendEvent(type, details),
  });

  // --- Timers, heartbeat, connectivity --------------------------------------------

  useEffect(() => {
    if (!running) return;
    const tick = window.setInterval(() => {
      const left = Math.max(0, deadlineRef.current - performance.now());
      setRemaining(left);
      // Time is up: submit, retrying every 10 s (reconnecting also submits).
      if (left <= 0 && navigator.onLine && Date.now() - lastAutoSubmit.current > 10_000) {
        lastAutoSubmit.current = Date.now();
        void submit(true);
      }
    }, 1000);
    const autosave = window.setInterval(() => void saveNow(), 15_000);
    return () => {
      window.clearInterval(tick);
      window.clearInterval(autosave);
    };
  }, [running, saveNow, submit]);

  const heartbeat = useCallback(async () => {
    if (!sessionRef.current || submittingRef.current) return;
    try {
      const result = await examCall<{ remainingMs: number; violationCount: number }>("/heartbeat", { method: "POST" });
      syncClock(result.remainingMs);
      setViolations(result.violationCount);
    } catch (err) {
      await handleExamError(err);
    }
  }, [examCall, handleExamError]);

  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => void heartbeat(), HEARTBEAT_MS);
    // Phones pause timers in the background; resync when visible again.
    const onVisible = () => !document.hidden && void heartbeat();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [running, heartbeat]);

  useEffect(() => {
    if (!running) return;
    setOnline(navigator.onLine);
    const onOffline = () => {
      setOnline(false);
      offlineSince.current = Date.now();
    };
    const onOnline = () => {
      setOnline(true);
      const queued = pendingEvents.current.splice(0);
      if (offlineSince.current)
        queued.push({ type: "OFFLINE", details: { seconds: Math.round((Date.now() - offlineSince.current) / 1000) } });
      offlineSince.current = null;
      void (async () => {
        await heartbeat();
        await saveNow();
        for (const event of queued) await sendEvent(event.type, event.details);
        if (deadlineRef.current - performance.now() <= 0) void submit(true);
      })();
    };
    window.addEventListener("offline", onOffline);
    window.addEventListener("online", onOnline);
    // Leaving or refreshing asks for confirmation.
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, [running, heartbeat, saveNow, sendEvent, submit]);

  // --- Render -----------------------------------------------------------------------

  const answeredCount = questions.filter((q) => isAnswered(q, answers[q.id])).length;
  const mcqQuestions = useMemo(() => questions.filter((q) => q.type === "MCQ"), [questions]);
  const writtenQuestions = useMemo(() => questions.filter((q) => q.type !== "MCQ"), [questions]);
  const promptHtml = useMemo(() => Object.fromEntries(questions.map((q) => [q.id, sanitizeHtml(q.prompt)])), [questions]);
  const parts = [
    ...(mcqQuestions.length ? [{ key: "MCQ" as const, label: "Multiple choice", questions: mcqQuestions }] : []),
    ...(writtenQuestions.length ? [{ key: "WRITTEN" as const, label: "Written", questions: writtenQuestions }] : []),
  ];
  const activePart = parts.find((p) => p.key === part) ?? parts[0];
  const partIndex = activePart ? parts.indexOf(activePart) : 0;
  const partLetter = (index: number) => String.fromCharCode(65 + index);
  // Numbers run on across the pages: multiple choice first, then written.
  const numberOf = (id: string) => [...mcqQuestions, ...writtenQuestions].findIndex((q) => q.id === id) + 1;
  /** Shows a page, at the top or at one of its questions. */
  const goTo = (key: "MCQ" | "WRITTEN", questionId?: string) => {
    setPart(key);
    window.setTimeout(() => {
      if (questionId) document.getElementById(`q-${questionId}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
      else window.scrollTo({ top: 0, behavior: "smooth" });
    }, 30);
  };
  const needsFullscreen = Boolean(policy?.requireFullscreen && canFullscreen && !guards.fullscreen);
  const contentHidden =
    running &&
    (guards.hidden ||
      guards.flash ||
      needsFullscreen ||
      (!touch && guards.blurred && Boolean(policy?.screenshotDeterrence || policy?.detectTabSwitch)));

  if (phase === "loading")
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
        <Loader2 size={18} className="mr-2 animate-spin" /> Loading exam…
      </div>
    );

  if (phase === "error" || !info)
    return (
      <Centered>
        <AlertCircle size={36} className="mx-auto text-rose-600" />
        <h1 className="mt-4 text-xl font-bold text-slate-900">Unable to open this exam</h1>
        <p className="mt-2 text-sm text-slate-600">{error || "The exam is unavailable."}</p>
        <Link href="/dashboard" className="mt-6 inline-block rounded-xl bg-primary-700 px-5 py-3 text-sm font-semibold text-white">
          Go to dashboard
        </Link>
      </Centered>
    );

  if (phase === "ended") {
    const message = END_MESSAGES[endReason];
    return (
      <Centered>
        {endReason === "MANUAL" ? (
          <CheckCircle2 size={40} className="mx-auto text-emerald-600" />
        ) : (
          <AlertTriangle size={40} className="mx-auto text-amber-500" />
        )}
        <h1 className="mt-4 text-2xl font-bold text-slate-900">{message.title}</h1>
        <p className="mt-2 text-sm leading-6 text-slate-600">{message.body}</p>
        <p className="mt-1 text-sm text-slate-500">{info.title}</p>
        <Link href="/dashboard" className="mt-6 inline-block rounded-xl bg-primary-700 px-5 py-3 text-sm font-semibold text-white">
          Go to dashboard
        </Link>
      </Centered>
    );
  }

  if (phase === "replaced")
    return (
      <Centered>
        <MonitorSmartphone size={40} className="mx-auto text-amber-500" />
        <h1 className="mt-4 text-xl font-bold text-slate-900">Exam opened somewhere else</h1>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          This exam is now open in another window or on another device. Only one session can be active at a time, and
          opening a second one is recorded as a violation.
        </p>
        <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
          <button
            type="button"
            onClick={() => {
              storage.remove(globalThis.sessionStorage, sessionKey(token));
              sessionRef.current = null;
              setPhase("intro");
            }}
            className="rounded-xl bg-primary-700 px-5 py-3 text-sm font-semibold text-white"
          >
            Continue on this device
          </button>
          <Link href="/dashboard" className="rounded-xl border border-slate-200 px-5 py-3 text-sm font-semibold text-slate-700">
            Go to dashboard
          </Link>
        </div>
      </Centered>
    );

  if (phase === "intro") {
    const resuming = info.status === "IN_PROGRESS";
    const serverNow = now + clockOffset.current;
    const msToOpen = !resuming && info.opensAt ? new Date(info.opensAt).getTime() - serverNow : 0;
    const notOpenYet = msToOpen > 0;
    const entryClosed = !resuming && Boolean(info.entryClosesAt) && serverNow > new Date(info.entryClosesAt!).getTime();
    const rules = [
      policy?.requireFullscreen &&
        (canFullscreen
          ? "The exam runs in full screen. Leaving full screen is recorded."
          : "Full screen isn't supported on this browser; leaving the exam is still recorded."),
      policy?.detectTabSwitch && "Switching tabs, windows or apps is recorded.",
      policy?.copyPasteProtection && "Copy, paste and drag-and-drop are disabled — type your answers yourself.",
      policy?.contextMenuProtection && "Right-click and long-press menus are disabled.",
      policy?.screenshotDeterrence && "Questions are hidden when the exam loses focus, and screenshot keys are recorded.",
      policy?.watermark && "Your name, ID and the time are shown faintly across the screen.",
      "Only one window or device can have the exam open at a time.",
      policy?.autoSubmit
        ? `After ${policy.maxViolations} allowed violation${policy.maxViolations === 1 ? "" : "s"}, the next one submits your exam automatically.`
        : "Violations are recorded and shared with the recruitment team.",
      "Answers are saved automatically, also if your connection drops. The timer keeps running on the server.",
    ].filter(Boolean) as string[];

    return (
      <div className="min-h-screen bg-slate-50 px-4 py-8 sm:py-12">
        <div className="mx-auto max-w-2xl space-y-5">
          <section className="rounded-3xl bg-slate-950 p-6 text-white sm:p-8">
            <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.2em] text-primary-300">
              <BookOpen size={15} /> TTouch Online Assessment
            </p>
            <h1 className="mt-3 text-2xl font-bold sm:text-3xl">{info.title}</h1>
            <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-300">
              <span className="inline-flex items-center gap-1"><Clock3 size={15} /> {info.durationMinutes} minutes</span>
              <span>{info.questionCount} questions</span>
              <span>{info.totalMarks} marks</span>
            </p>
            {!resuming && (info.opensAt || info.entryClosesAt) && (
              <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-300">
                {info.opensAt && <span>Opens {scheduleTime(info.opensAt)}</span>}
                {info.entryClosesAt && <span>Start by {scheduleTime(info.entryClosesAt)}</span>}
              </p>
            )}
            {resuming && info.remainingMs !== null && (
              <p className="mt-4 rounded-xl bg-white/10 px-4 py-3 text-sm">
                You already started this exam. <strong>{formatClock(info.remainingMs)}</strong> remaining — the timer kept running.
              </p>
            )}
          </section>

          {info.instructions && (
            <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
              <h2 className="text-sm font-bold uppercase tracking-wide text-slate-500">Instructions</h2>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-700">{info.instructions}</p>
            </section>
          )}

          <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
            <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-slate-500">
              <ShieldCheck size={16} /> Exam rules
            </h2>
            <ul className="mt-3 space-y-2 text-sm leading-6 text-slate-700">
              {rules.map((rule) => (
                <li key={rule} className="flex gap-2">
                  <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-primary-500" />
                  {rule}
                </li>
              ))}
            </ul>
          </section>

          {!info.device.allowed ? (
            <p className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
              <MonitorSmartphone size={18} className="mt-0.5 shrink-0" />
              This exam can&apos;t be taken on a {info.device.type.toLowerCase()} device. Please open the link on an allowed device.
            </p>
          ) : (
            <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
              {notOpenYet && (
                <div role="status" className="flex items-center gap-3 rounded-xl border border-sky-200 bg-sky-50 p-4 text-sm text-sky-800">
                  <Timer size={20} className="shrink-0 text-sky-600" />
                  <span>
                    This exam opens on <strong>{scheduleTime(info.opensAt!)}</strong>. Starts in{" "}
                    <strong className="font-mono tabular-nums" aria-live="off">{formatCountdown(msToOpen)}</strong> — keep this page open; the button unlocks automatically.
                  </span>
                </div>
              )}
              {entryClosed && (
                <p className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
                  Entry to this exam closed on {scheduleTime(info.entryClosesAt!)}. Contact the recruitment team if you need help.
                </p>
              )}
              <label className="flex items-start gap-3 text-sm text-slate-700">
                <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-1 h-4 w-4 accent-primary-600" />
                I have read the rules and will complete the exam myself without leaving this screen.
              </label>
              <button
                type="button"
                disabled={!agreed || starting || notOpenYet || entryClosed}
                onClick={() => void start()}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary-700 px-5 py-3.5 text-sm font-bold text-white hover:bg-primary-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {starting ? <Loader2 size={17} className="animate-spin" /> : policy?.requireFullscreen && canFullscreen ? <Maximize size={17} /> : <Send size={17} />}
                {notOpenYet ? `Opens in ${formatCountdown(msToOpen)}` : resuming ? "Resume exam" : "Start exam"}
                {!notOpenYet && policy?.requireFullscreen && canFullscreen ? " in full screen" : ""}
              </button>
              {!resuming && <p className="text-center text-xs text-slate-500">The timer starts when you press Start.</p>}
            </section>
          )}
        </div>
      </div>
    );
  }

  // phase === "running"
  const total = questions.length;
  const progress = total ? Math.round((answeredCount / total) * 100) : 0;
  const lowTime = remaining <= 5 * 60_000;

  return (
    <div
      className={`min-h-screen bg-slate-50 ${policy?.copyPasteProtection ? "select-none" : ""} ${policy?.contextMenuProtection ? "[-webkit-touch-callout:none]" : ""}`}
    >
      {policy?.screenshotDeterrence && (
        <style>{`@media print { body * { display: none !important; } body::after { content: "Printing is disabled during the exam."; } }`}</style>
      )}
      {policy?.watermark && <Watermark name={info.candidate.name} reference={info.candidate.reference} />}

      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-slate-900 sm:text-base">{info.title}</p>
            <p className="text-xs text-slate-500">
              {answeredCount}/{total} answered
              {policy && (
                <span className={`ml-2 font-semibold ${violations ? "text-rose-600" : "text-slate-400"}`}>
                  · Violations {violations}{policy.autoSubmit ? `/${policy.maxViolations}` : ""}
                </span>
              )}
            </p>
          </div>
          <div
            role="timer"
            aria-live="off"
            className={`flex items-center gap-2 rounded-xl px-3 py-2 font-mono text-lg font-bold tabular-nums ${lowTime ? "bg-rose-50 text-rose-700" : "bg-primary-50 text-primary-700"}`}
          >
            <Clock3 size={18} /> {formatClock(remaining)}
          </div>
        </div>
        <div className="h-1 bg-slate-100">
          <div className="h-full bg-primary-600 transition-all" style={{ width: `${progress}%` }} />
        </div>
      </header>

      {!online && (
        <div className="sticky top-[61px] z-20 flex items-center justify-center gap-2 bg-amber-500 px-4 py-2 text-center text-sm font-semibold text-white">
          <WifiOff size={16} /> You&apos;re offline. Keep going — your answers are kept on this device and sync when you reconnect.
        </div>
      )}

      <main className="mx-auto grid max-w-6xl items-start gap-5 px-4 py-5 lg:grid-cols-[minmax(0,1fr)_260px]">
        <div className="min-w-0 space-y-4">
          {parts.length > 1 && (
            <div role="tablist" aria-label="Exam parts" className="grid grid-cols-2 gap-1.5 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-sm">
              {parts.map((p, i) => {
                const done = p.questions.filter((q) => isAnswered(q, answers[q.id])).length;
                const active = p.key === activePart?.key;
                return (
                  <button
                    key={p.key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => goTo(p.key)}
                    className={`rounded-xl px-3 py-2.5 text-left transition ${active ? "bg-primary-700 text-white" : "text-slate-600 hover:bg-slate-50"}`}
                  >
                    <span className="block text-[11px] font-bold uppercase tracking-wide opacity-80">Part {partLetter(i)}</span>
                    <span className="block text-sm font-bold">
                      {p.label} · {done}/{p.questions.length} answered
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {activePart && (
            <section aria-label={`${activePart.label} questions`} className="space-y-4">
              <h2 className="px-1 text-sm font-bold uppercase tracking-wide text-slate-500">
                {parts.length > 1 ? `Part ${partLetter(partIndex)} · ` : ""}
                {activePart.label} questions
                <span className="ml-2 font-semibold normal-case tracking-normal text-slate-400">
                  ({activePart.questions.length} question{activePart.questions.length === 1 ? "" : "s"} · {activePart.questions.reduce((n, q) => n + q.marks, 0)} marks)
                </span>
              </h2>

              {activePart.questions.map((q) => {
                const answered = isAnswered(q, answers[q.id]);
                return (
                  <article
                    key={q.id}
                    id={`q-${q.id}`}
                    aria-label={`Question ${numberOf(q.id)}`}
                    className="scroll-mt-28 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
                  >
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                      <span className={`rounded-full px-3 py-1.5 text-xs font-bold ${answered ? "bg-emerald-50 text-emerald-700" : "bg-primary-50 text-primary-700"}`}>
                        Question {numberOf(q.id)}
                        {answered && " · answered"}
                      </span>
                      <span className="text-sm font-semibold text-slate-500">{q.marks} marks</span>
                    </div>

                    <div className="rich-content mb-5 text-base leading-7 text-slate-900" dangerouslySetInnerHTML={{ __html: promptHtml[q.id] ?? "" }} />

                    {q.type === "MCQ" ? (
                      <div className="space-y-2.5">
                        {(q.options ?? []).map((option, index) => {
                          const selected = answers[q.id]?.selectedOption === index;
                          return (
                            <label
                              key={index}
                              className={`flex cursor-pointer items-center gap-3 rounded-xl border p-3.5 transition ${selected ? "border-primary-500 bg-primary-50" : "border-slate-200 hover:border-primary-300"}`}
                            >
                              <input
                                type="radio"
                                name={q.id}
                                checked={selected}
                                disabled={submitting}
                                onChange={() => setAnswer(q.id, { selectedOption: index })}
                                className="h-5 w-5 shrink-0 accent-primary-700"
                              />
                              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-xs font-bold text-slate-600">
                                {String.fromCharCode(65 + index)}
                              </span>
                              <span className="text-sm leading-6 text-slate-800">{option}</span>
                            </label>
                          );
                        })}
                      </div>
                    ) : (
                      <textarea
                        rows={8}
                        value={answers[q.id]?.textAnswer ?? ""}
                        onChange={(e) => setAnswer(q.id, { textAnswer: e.target.value })}
                        disabled={submitting}
                        maxLength={20000}
                        autoComplete="off"
                        aria-label={`Answer to question ${numberOf(q.id)}`}
                        placeholder="Type your answer here…"
                        className="w-full resize-y select-text rounded-xl border border-slate-200 p-4 text-base leading-7 text-slate-800 outline-none focus:border-primary-400 focus:ring-4 focus:ring-primary-50"
                      />
                    )}
                  </article>
                );
              })}

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                {partIndex > 0 ? (
                  <button
                    type="button"
                    onClick={() => goTo(parts[partIndex - 1].key)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <ChevronLeft size={17} /> Back to {parts[partIndex - 1].label.toLowerCase()}
                  </button>
                ) : (
                  <span className="text-xs text-slate-500">Answers save automatically.</span>
                )}
                {partIndex < parts.length - 1 ? (
                  <button type="button" onClick={() => goTo(parts[partIndex + 1].key)} className="inline-flex items-center gap-1.5 rounded-xl bg-primary-700 px-5 py-2.5 text-sm font-bold text-white hover:bg-primary-800 disabled:opacity-50">
                    Next: {parts[partIndex + 1].label.toLowerCase()} questions <ChevronRight size={17} />
                  </button>
                ) : (
                  <button type="button" onClick={() => setConfirmSubmit(true)} disabled={submitting} className="inline-flex items-center gap-1.5 rounded-xl bg-primary-700 px-5 py-2.5 text-sm font-bold text-white hover:bg-primary-800 disabled:opacity-50">
                    <Send size={16} /> Finish exam
                  </button>
                )}
              </div>
            </section>
          )}
        </div>

        <aside className="space-y-4 lg:sticky lg:top-24">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-sm font-bold text-slate-900">Questions</p>
            {parts.map((p, i) => (
              <div key={p.key} className="mt-3">
                <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                  {parts.length > 1 ? `Part ${partLetter(i)} · ` : ""}
                  {p.label}
                </p>
                <div className="grid grid-cols-6 gap-2 sm:grid-cols-8 lg:grid-cols-5">
                  {p.questions.map((q) => (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => goTo(p.key, q.id)}
                      aria-label={`Go to question ${numberOf(q.id)}`}
                      className={`flex h-10 items-center justify-center rounded-lg text-xs font-bold ${
                        isAnswered(q, answers[q.id]) ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-600"
                      } ${p.key === activePart?.key ? "ring-1 ring-inset ring-primary-300" : ""}`}
                    >
                      {numberOf(q.id)}
                    </button>
                  ))}
                </div>
              </div>
            ))}
            <p className="mt-3 flex items-center gap-1.5 text-xs text-slate-500">
              <Save size={13} />
              {saveState === "saving"
                ? "Saving…"
                : saveState === "error"
                  ? online
                    ? "Couldn't save — retrying. Your answers are kept on this device."
                    : "Offline — answers kept on this device."
                  : saveState === "saved"
                    ? "All answers saved"
                    : "Unsaved changes"}
            </p>
            <button
              type="button"
              onClick={() => setConfirmSubmit(true)}
              disabled={submitting}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-primary-700 px-4 py-3 text-sm font-bold text-white hover:bg-primary-800 disabled:opacity-50"
            >
              {submitting ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />} Submit exam
            </button>
          </div>
        </aside>
      </main>

      {/* Questions hidden while the exam isn't the active, full-screen window;
          a violation warning appears on top, never instead of it. */}
      {contentHidden && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950 p-6 text-center text-white">
          <div className="max-w-sm">
            {needsFullscreen ? <Maximize size={36} className="mx-auto text-primary-300" /> : <EyeOff size={36} className="mx-auto text-primary-300" />}
            <h2 className="mt-4 text-xl font-bold">{needsFullscreen ? "Full screen is required" : "Exam content hidden"}</h2>
            <p className="mt-2 text-sm text-slate-300">
              {needsFullscreen
                ? "Return to full screen to continue your exam. The timer is still running."
                : "Return to this window to continue. Leaving the exam is recorded."}
            </p>
            {needsFullscreen && (
              <button
                type="button"
                onClick={() => {
                  guards.quiet(1500);
                  void enterFullscreen();
                }}
                className="mt-5 inline-flex items-center gap-2 rounded-xl bg-primary-600 px-5 py-3 text-sm font-bold"
              >
                <Maximize size={16} /> Return to full screen
              </button>
            )}
          </div>
        </div>
      )}

      {warning && policy && (
        <div role="alertdialog" aria-modal="true" aria-labelledby="violation-title" className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/80 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <AlertTriangle size={32} className="text-amber-500" />
            <h2 id="violation-title" className="mt-3 text-lg font-bold text-slate-900">
              Warning: violation recorded
            </h2>
            <p className="mt-2 text-sm leading-6 text-slate-700">{policy.warningMessage}</p>
            {policy.autoSubmit && (
              <p className="mt-3 rounded-xl bg-rose-50 p-3 text-sm font-semibold text-rose-700">
                Violation {warning.count} of {policy.maxViolations} allowed.
                {warning.count >= policy.maxViolations
                  ? " The next violation submits your exam automatically."
                  : ` ${policy.maxViolations - warning.count} more allowed before automatic submission.`}
              </p>
            )}
            <button
              type="button"
              onClick={() => {
                setWarning(null);
                if (policy.requireFullscreen) {
                  guards.quiet(1500);
                  void enterFullscreen();
                }
              }}
              className="mt-5 w-full rounded-xl bg-primary-700 px-5 py-3 text-sm font-bold text-white"
            >
              I understand — return to the exam
            </button>
          </div>
        </div>
      )}

      {confirmSubmit && (
        <div role="dialog" aria-modal="true" aria-labelledby="submit-title" className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <FileText size={28} className="text-primary-600" />
            <h2 id="submit-title" className="mt-3 text-lg font-bold text-slate-900">Submit your exam?</h2>
            <p className="mt-2 text-sm text-slate-600">
              You answered {answeredCount} of {total} questions.
              {total - answeredCount > 0 && ` ${total - answeredCount} unanswered.`} You can&apos;t change answers after submitting.
            </p>
            <div className="mt-5 flex gap-3">
              <button type="button" onClick={() => setConfirmSubmit(false)} className="flex-1 rounded-xl border border-slate-200 px-4 py-3 text-sm font-semibold text-slate-700">
                Keep working
              </button>
              <button type="button" disabled={submitting} onClick={() => void submit(false)} className="flex-1 rounded-xl bg-primary-700 px-4 py-3 text-sm font-bold text-white disabled:opacity-50">
                {submitting ? "Submitting…" : "Submit"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">{children}</div>
    </div>
  );
}
