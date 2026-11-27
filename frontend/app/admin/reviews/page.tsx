"use client";
import { useEffect, useState } from "react";
import { request, patch } from "@/lib/api";
import toast from "react-hot-toast";
export default function Reviews() {
  const [attempts, setAttempts] = useState<any[]>([]);
  const [busy, setBusy] = useState("");
  async function load() {
    try {
      setAttempts(await request("/admin/attempts"));
    } catch (e: any) {
      toast.error(e.message);
    }
  }
  useEffect(() => {
    load();
  }, []);
  async function evaluate(id: string) {
    setBusy(id);
    try {
      const r: any = await request(`/admin/attempts/${id}/ai-evaluate`, {
        method: "POST",
      });
      toast.success(
        `AI evaluated ${r.results.filter((x: any) => !x.error).length} answers; review required`,
      );
      await load();
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setBusy("");
    }
  }
  async function mark(id: string, marks: number, max: number) {
    const value = window.prompt(`Award marks (0-${max})`, String(marks));
    if (value === null) return;
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0 || n > max)
      return toast.error("Invalid mark");
    try {
      await patch(`/admin/answers/${id}`, { awardedMarks: n });
      toast.success("Marks saved");
      await load();
    } catch (e: any) {
      toast.error(e.message);
    }
  }
  async function finalize(id: string) {
    if (!confirm("Finalize human-reviewed marks?")) return;
    try {
      await request(`/admin/attempts/${id}/finalize`, {
        method: "POST",
        body: JSON.stringify({ notes: "Reviewed by HR" }),
      });
      toast.success("Review finalized");
      await load();
    } catch (e: any) {
      toast.error(e.message);
    }
  }
  return (
    <main className="space-y-5">
      <h1>Exam Evaluation & Human Review</h1>
      <p className="text-slate-600">
        AI grades are advisory. Review every answer before finalizing.
      </p>
      {attempts.map((a) => (
        <section className="card space-y-4" key={a.id}>
          <div className="flex flex-wrap justify-between gap-3">
            <div>
              <h2>
                {a.user.name} — {a.exam.title}
              </h2>
              <p className="text-sm">
                {a.user.email} · {a.status} · Score: {a.score ?? "Pending"}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                className="btn"
                disabled={busy === a.id}
                onClick={() => evaluate(a.id)}
              >
                AI suggestions
              </button>
              <button className="btn" onClick={() => finalize(a.id)}>
                Finalize review
              </button>
            </div>
          </div>
          {a.answers.map((ans: any) => (
            <div key={ans.id} className="rounded-xl border p-4 space-y-2">
              <strong>{ans.question.prompt}</strong>
              <p className="whitespace-pre-wrap text-sm">
                {ans.question.type === "MCQ"
                  ? `Selected option: ${ans.selectedOption}`
                  : ans.textAnswer || "(No answer)"}
              </p>
              <p className="text-sm">
                AI suggested: {ans.aiSuggestedMarks ?? "—"} /{" "}
                {ans.question.marks} · Reviewer awarded:{" "}
                {ans.awardedMarks ?? "Pending"}
              </p>
              <p className="text-sm text-slate-500">{ans.feedback}</p>
              <button
                className="btn"
                onClick={() =>
                  mark(
                    ans.id,
                    ans.awardedMarks ?? ans.aiSuggestedMarks ?? 0,
                    ans.question.marks,
                  )
                }
              >
                Set reviewer marks
              </button>
            </div>
          ))}
        </section>
      ))}
    </main>
  );
}
