// One colour per status, shared by every badge (admin and candidate pages).
const TONES: Record<string, { badge: string; dot: string }> = {
  // Applications, in pipeline order
  APPLIED: { badge: "bg-sky-50 text-sky-700 ring-sky-200", dot: "bg-sky-500" },
  SHORTLISTED: { badge: "bg-indigo-50 text-indigo-700 ring-indigo-200", dot: "bg-indigo-500" },
  EXAM_INVITED: { badge: "bg-violet-50 text-violet-700 ring-violet-200", dot: "bg-violet-500" },
  EXAM_COMPLETED: { badge: "bg-cyan-50 text-cyan-700 ring-cyan-200", dot: "bg-cyan-500" },
  EXAM_PASSED: { badge: "bg-teal-50 text-teal-700 ring-teal-200", dot: "bg-teal-500" },
  EXAM_FAILED: { badge: "bg-orange-50 text-orange-700 ring-orange-200", dot: "bg-orange-500" },
  INTERVIEW: { badge: "bg-amber-50 text-amber-700 ring-amber-200", dot: "bg-amber-500" },
  HIRED: { badge: "bg-emerald-50 text-emerald-700 ring-emerald-200", dot: "bg-emerald-500" },
  REJECTED: { badge: "bg-rose-50 text-rose-700 ring-rose-200", dot: "bg-rose-500" },

  // Job posts
  DRAFT: { badge: "bg-slate-100 text-slate-700 ring-slate-200", dot: "bg-slate-400" },
  PUBLISHED: { badge: "bg-emerald-50 text-emerald-700 ring-emerald-200", dot: "bg-emerald-500" },
  CLOSED: { badge: "bg-rose-50 text-rose-700 ring-rose-200", dot: "bg-rose-500" },

  // Exam attempts
  INVITED: { badge: "bg-violet-50 text-violet-700 ring-violet-200", dot: "bg-violet-500" },
  STARTED: { badge: "bg-sky-50 text-sky-700 ring-sky-200", dot: "bg-sky-500" },
  SUBMITTED: { badge: "bg-amber-50 text-amber-700 ring-amber-200", dot: "bg-amber-500" },
  REVIEWED: { badge: "bg-emerald-50 text-emerald-700 ring-emerald-200", dot: "bg-emerald-500" },
};

const FALLBACK = { badge: "bg-slate-100 text-slate-700 ring-slate-200", dot: "bg-slate-400" };

export const statusTone = (status: string) => TONES[status] ?? FALLBACK;
