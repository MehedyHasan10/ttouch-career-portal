
"use client";

import { Suspense, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import toast from "react-hot-toast";
import { post } from "@/lib/api";
import {
  ArrowRight,
  BriefcaseBusiness,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  LockKeyhole,
  ShieldCheck,
} from "lucide-react";

function ResetPasswordForm() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const token = searchParams.get("token");

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] =
    useState(false);

  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (busy || success) return;

    if (!token) {
      toast.error("Invalid or missing password reset token");
      return;
    }

    if (password.length < 8) {
      toast.error("Password must contain at least 8 characters");
      return;
    }

    if (password !== confirmPassword) {
      toast.error("Passwords do not match");
      return;
    }

    setBusy(true);

    try {
      await post("/auth/reset-password", {
        token,
        password,
      });

      setSuccess(true);
      setPassword("");
      setConfirmPassword("");

      toast.success("Password updated successfully");
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Unable to reset password. Please try again."
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    // Fills the shell's content area (its min-height minus vertical padding)
    // so the card sits in the middle of the screen, like the login page.
    <div className="flex min-h-[calc(100vh-188px)] items-center sm:min-h-[calc(100vh-204px)]">
    <div className="mx-auto grid w-full max-w-5xl overflow-hidden rounded-2xl sm:rounded-3xl lg:min-h-[620px] border border-slate-200 bg-white shadow-xl shadow-slate-200/50 lg:grid-cols-2">
      {/* LEFT PANEL */}
      <section className="relative hidden flex-col justify-between overflow-hidden bg-slate-950 p-10 text-white lg:flex">
        <div className="pointer-events-none absolute -right-20 -top-20 h-80 w-80 rounded-full bg-primary-500/20 blur-3xl" />

        <div className="relative">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary-600">
              <BriefcaseBusiness size={24} />
            </div>

            <div>
              <p className="text-lg font-bold">TTouch Careers</p>
              <p className="text-xs text-primary-200">
                Recruitment & Talent Management
              </p>
            </div>
          </div>

          <h1 className="mt-20 text-4xl font-bold leading-tight">
            Secure your account.
            <span className="mt-2 block text-primary-300">
              Continue your journey.
            </span>
          </h1>

          <p className="mt-6 max-w-sm text-sm leading-7 text-slate-300">
            Create a new password to regain access to your
            candidate account and continue exploring career
            opportunities with TTouch.
          </p>
        </div>

        <div className="relative space-y-5">
          <div className="flex items-center gap-3 text-sm text-slate-200">
            <CheckCircle2
              size={19}
              className="text-primary-300"
            />
            Secure password reset
          </div>

          <div className="flex items-center gap-3 text-sm text-slate-200">
            <CheckCircle2
              size={19}
              className="text-primary-300"
            />
            Protect your candidate account
          </div>

          <div className="flex items-center gap-3 text-sm text-slate-200">
            <CheckCircle2
              size={19}
              className="text-primary-300"
            />
            Return to your career dashboard
          </div>

          <div className="border-t border-white/10 pt-6 text-xs text-slate-400">
            © TTouch Career Portal
          </div>
        </div>
      </section>

      {/* RIGHT PANEL */}
      <section className="flex flex-col justify-center px-5 py-8 sm:px-12 sm:py-12 lg:px-14">
        <div className="mb-8">
          <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary-50 text-primary-700">
            <KeyRound size={27} />
          </div>

          <p className="text-xs font-bold uppercase tracking-widest text-primary-700">
            Account Security
          </p>

          <h2 className="mt-3 text-3xl font-bold tracking-tight text-slate-900">
            Reset your password
          </h2>

          <p className="mt-3 text-sm leading-6 text-slate-500">
            Enter a new password below to secure your account.
          </p>
        </div>

        {!token ? (
          <div className="space-y-5">
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 p-5"
            >
              <p className="font-semibold text-rose-800">
                Invalid reset link
              </p>

              <p className="mt-2 text-sm leading-6 text-rose-700">
                This password reset link is missing its
                security token. Please request a new link.
              </p>
            </div>

            <Link
              href="/forgot-password"
              className="inline-flex items-center gap-2 rounded-xl bg-primary-700 px-5 py-3 text-sm font-bold text-white hover:bg-primary-800"
            >
              Request New Reset Link
              <ArrowRight size={17} />
            </Link>
          </div>
        ) : success ? (
          <div className="space-y-5">
            <div
              role="status"
              className="rounded-xl border border-emerald-200 bg-emerald-50 p-5"
            >
              <CheckCircle2
                size={32}
                className="text-emerald-600"
              />

              <h3 className="mt-4 text-lg font-bold text-emerald-900">
                Password updated successfully
              </h3>

              <p className="mt-2 text-sm leading-6 text-emerald-700">
                Your password has been changed. You can now
                sign in using your new password.
              </p>
            </div>

            <button
              type="button"
              onClick={() => router.replace("/login")}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary-700 px-5 text-sm font-bold text-white hover:bg-primary-800"
            >
              Continue to Login
              <ArrowRight size={18} />
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-5">
            {/* NEW PASSWORD */}
            <div>
              <label
                htmlFor="new-password"
                className="mb-2 block text-sm font-semibold text-slate-700"
              >
                New password
              </label>

              <div className="relative">
                <LockKeyhole
                  size={18}
                  className="pointer-events-none absolute left-4 top-3.5 text-slate-400"
                />

                <input
                  id="new-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  placeholder="Enter new password"
                  value={password}
                  onChange={(event) =>
                    setPassword(event.target.value)
                  }
                  minLength={8}
                  required
                  disabled={busy}
                  className="h-12 w-full rounded-xl border border-slate-200 bg-white pl-11 pr-12 text-sm text-slate-900 outline-none focus:border-primary-400 focus:ring-4 focus:ring-primary-50"
                />

                <button
                  type="button"
                  onClick={() =>
                    setShowPassword((previous) => !previous)
                  }
                  aria-label={
                    showPassword
                      ? "Hide password"
                      : "Show password"
                  }
                  className="absolute right-3 top-3 rounded-lg p-1 text-slate-500 hover:text-primary-700"
                >
                  {showPassword ? (
                    <EyeOff size={19} />
                  ) : (
                    <Eye size={19} />
                  )}
                </button>
              </div>

              <p className="mt-2 text-xs text-slate-500">
                Use at least 8 characters.
              </p>
            </div>

            {/* CONFIRM PASSWORD */}
            <div>
              <label
                htmlFor="confirm-password"
                className="mb-2 block text-sm font-semibold text-slate-700"
              >
                Confirm new password
              </label>

              <div className="relative">
                <LockKeyhole
                  size={18}
                  className="pointer-events-none absolute left-4 top-3.5 text-slate-400"
                />

                <input
                  id="confirm-password"
                  type={
                    showConfirmPassword ? "text" : "password"
                  }
                  autoComplete="new-password"
                  placeholder="Re-enter new password"
                  value={confirmPassword}
                  onChange={(event) =>
                    setConfirmPassword(event.target.value)
                  }
                  required
                  disabled={busy}
                  className="h-12 w-full rounded-xl border border-slate-200 bg-white pl-11 pr-12 text-sm text-slate-900 outline-none focus:border-primary-400 focus:ring-4 focus:ring-primary-50"
                />

                <button
                  type="button"
                  onClick={() =>
                    setShowConfirmPassword(
                      (previous) => !previous
                    )
                  }
                  aria-label={
                    showConfirmPassword
                      ? "Hide password"
                      : "Show password"
                  }
                  className="absolute right-3 top-3 rounded-lg p-1 text-slate-500 hover:text-primary-700"
                >
                  {showConfirmPassword ? (
                    <EyeOff size={19} />
                  ) : (
                    <Eye size={19} />
                  )}
                </button>
              </div>

              {confirmPassword &&
                password !== confirmPassword && (
                  <p className="mt-2 text-xs text-rose-600">
                    Passwords do not match.
                  </p>
                )}
            </div>

            <button
              type="submit"
              disabled={
                busy ||
                password.length < 8 ||
                password !== confirmPassword
              }
              className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary-700 px-5 text-sm font-bold text-white transition hover:bg-primary-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy ? (
                "Updating password..."
              ) : (
                <>
                  Update Password
                  <ArrowRight size={18} />
                </>
              )}
            </button>
          </form>
        )}

        <div className="mt-7 border-t border-slate-100 pt-6 text-center">
          <Link
            href="/login"
            className="text-sm font-semibold text-primary-700 hover:underline"
          >
            Back to Login
          </Link>
        </div>

        <div className="mt-8 flex items-center justify-center gap-2 text-xs text-slate-400">
          <ShieldCheck size={15} />
          Secure password recovery
        </div>
      </section>
    </div>
    </div>
  );
}

export default function Reset() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          Loading password reset...
        </div>
      }
    >
      <ResetPasswordForm />
    </Suspense>
  );
}
