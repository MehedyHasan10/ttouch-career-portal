"use client";

import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { Loader2, Save } from "lucide-react";
import { request } from "@/lib/api";
import Modal from "./Modal";
import ExamSecurityForm, { validatePolicy, type ExamPolicy } from "./ExamSecurityForm";

type Response = { useGlobal: boolean; policy: ExamPolicy; global: ExamPolicy };

/** Security settings of one exam: the global defaults or its own. */
export default function ExamSecurityModal({ exam, onClose }: { exam: { id: string; title: string }; onClose: () => void }) {
  const [useGlobal, setUseGlobal] = useState(true);
  const [policy, setPolicy] = useState<ExamPolicy | null>(null);
  const [global, setGlobal] = useState<ExamPolicy | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    request<Response>(`/admin/exams/${exam.id}/security`)
      .then((r) => {
        setUseGlobal(r.useGlobal);
        setPolicy(r.policy);
        setGlobal(r.global);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Unable to load settings"));
  }, [exam.id]);

  async function save() {
    if (!policy) return;
    if (!useGlobal) {
      const problem = validatePolicy(policy);
      if (problem) return toast.error(problem);
    }
    setSaving(true);
    try {
      await request(`/admin/exams/${exam.id}/security`, {
        method: "PUT",
        body: JSON.stringify(useGlobal ? { useGlobal: true } : { useGlobal: false, policy }),
      });
      toast.success(useGlobal ? "Exam uses the global security settings" : "Exam security settings saved");
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Unable to save");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      size="xl"
      title={`Exam security — ${exam.title}`}
      subtitle="Applies when candidates start or resume this exam."
      onClose={onClose}
      locked={saving}
      footer={
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} disabled={saving} className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">
            Cancel
          </button>
          <button type="button" onClick={() => void save()} disabled={saving || !policy} className="inline-flex items-center gap-2 rounded-xl bg-primary-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-primary-700 disabled:opacity-50">
            {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} Save
          </button>
        </div>
      }
    >
      <div className="space-y-5 p-5 sm:p-6">
        {error ? (
          <p className="rounded-xl bg-rose-50 p-4 text-sm text-rose-700">{error}</p>
        ) : !policy || !global ? (
          <p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 size={16} className="animate-spin" /> Loading…</p>
        ) : (
          <>
            <div className="grid gap-2 sm:grid-cols-2">
              {[
                { value: true, title: "Use global settings", text: "Follows Settings → Exam Security, including later changes." },
                { value: false, title: "Custom settings for this exam", text: "Starts from the global settings; change what this exam needs." },
              ].map((option) => (
                <label
                  key={String(option.value)}
                  className={`cursor-pointer rounded-xl border p-4 ${useGlobal === option.value ? "border-primary-400 bg-primary-50/60" : "border-slate-200 hover:border-primary-200"}`}
                >
                  <span className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                    <input
                      type="radio"
                      name="exam-security-mode"
                      checked={useGlobal === option.value}
                      onChange={() => {
                        setUseGlobal(option.value);
                        if (option.value) setPolicy(global);
                      }}
                      className="accent-primary-600"
                    />
                    {option.title}
                  </span>
                  <span className="mt-1 block pl-6 text-xs text-slate-500">{option.text}</span>
                </label>
              ))}
            </div>
            <ExamSecurityForm value={useGlobal ? global : policy} onChange={setPolicy} disabled={useGlobal || saving} />
          </>
        )}
      </div>
    </Modal>
  );
}
