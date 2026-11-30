"use client";

import { useState, type FormEvent } from "react";
import toast from "react-hot-toast";
import { Eye, EyeOff, KeyRound, Loader2 } from "lucide-react";
import { post } from "@/lib/api";

type Fields = "currentPassword" | "newPassword" | "confirmPassword";

const LABELS: Record<Fields, string> = {
  currentPassword: "Current password",
  newPassword: "New password",
  confirmPassword: "Confirm new password",
};

const AUTOCOMPLETE: Record<Fields, string> = {
  currentPassword: "current-password",
  newPassword: "new-password",
  confirmPassword: "new-password",
};

const empty: Record<Fields, string> = {
  currentPassword: "",
  newPassword: "",
  confirmPassword: "",
};

export default function ChangePasswordForm({ onChanged }: { onChanged?: () => void }) {
  const [values, setValues] = useState(empty);
  const [errors, setErrors] = useState<Partial<Record<Fields, string>>>({});
  const [visible, setVisible] = useState<Partial<Record<Fields, boolean>>>({});
  const [saving, setSaving] = useState(false);

  function validate() {
    const next: Partial<Record<Fields, string>> = {};
    if (!values.currentPassword) next.currentPassword = "Enter your current password";
    if (values.newPassword.length < 8) next.newPassword = "Use at least 8 characters";
    else if (values.newPassword === values.currentPassword)
      next.newPassword = "New password must be different from the current one";
    if (values.confirmPassword !== values.newPassword)
      next.confirmPassword = "Passwords do not match";
    return next;
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;

    const validation = validate();
    setErrors(validation);
    if (Object.keys(validation).length) return;

    setSaving(true);
    try {
      await post("/auth/change-password", {
        currentPassword: values.currentPassword,
        newPassword: values.newPassword,
      });
      setValues(empty);
      setVisible({});
      toast.success("Password changed. Other devices have been signed out.");
      onChanged?.();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unable to change password";
      if (/current password/i.test(message)) setErrors({ currentPassword: message });
      toast.error(message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={submit}
      noValidate
      className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
    >
      <div className="mb-5 flex items-center gap-3">
        <div className="rounded-xl bg-primary-50 p-2.5 text-primary-700">
          <KeyRound size={20} />
        </div>
        <div>
          <h2 className="text-lg font-bold text-slate-900">Change password</h2>
          <p className="text-xs text-slate-500">
            Use at least 8 characters. Your other devices will be signed out.
          </p>
        </div>
      </div>

      <div className="space-y-4">
        {(Object.keys(LABELS) as Fields[]).map((key) => (
          <div key={key}>
            <label htmlFor={`password-${key}`} className="mb-2 block text-sm font-semibold text-slate-700">
              {LABELS[key]}
            </label>
            <div className="relative">
              <input
                id={`password-${key}`}
                type={visible[key] ? "text" : "password"}
                autoComplete={AUTOCOMPLETE[key]}
                value={values[key]}
                disabled={saving}
                onChange={(e) => {
                  setValues((prev) => ({ ...prev, [key]: e.target.value }));
                  setErrors((prev) => ({ ...prev, [key]: undefined }));
                }}
                className={`h-12 w-full rounded-xl border bg-white pl-4 pr-12 text-sm outline-none focus:border-primary-400 focus:ring-4 focus:ring-primary-50 ${
                  errors[key] ? "border-rose-300" : "border-slate-200"
                }`}
              />
              <button
                type="button"
                onClick={() => setVisible((prev) => ({ ...prev, [key]: !prev[key] }))}
                aria-label={visible[key] ? "Hide password" : "Show password"}
                className="absolute right-3 top-3 rounded-lg p-1 text-slate-500 hover:text-primary-700"
              >
                {visible[key] ? <EyeOff size={19} /> : <Eye size={19} />}
              </button>
            </div>
            {errors[key] && <p className="mt-1.5 text-xs text-rose-600">{errors[key]}</p>}
          </div>
        ))}
      </div>

      <button
        type="submit"
        disabled={saving}
        className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-primary-700 px-6 py-3 text-sm font-bold text-white hover:bg-primary-800 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
      >
        {saving && <Loader2 size={17} className="animate-spin" />}
        {saving ? "Updating..." : "Update password"}
      </button>
    </form>
  );
}
