
"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import toast from "react-hot-toast";
import { post } from "@/lib/api";
import {
  ArrowLeft,
  ArrowRight,
  BriefcaseBusiness,
  CheckCircle2,
  KeyRound,
  Mail,
  ShieldCheck,
} from "lucide-react";

type ForgotPasswordResponse = {
  message?: string;
};

export default function Forgot() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (busy) return;

    const normalizedEmail = email.trim().toLowerCase();

    if (!normalizedEmail) {
      toast.error("Please enter your email address");
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      toast.error("Please enter a valid email address");
      return;
    }

    setBusy(true);

    try {
      const response = await post<ForgotPasswordResponse>(
        "/auth/forgot-password",
        {
          email: normalizedEmail,
        }
      );

      setSubmitted(true);

      toast.success(
        response?.message ||
          "If an account exists, reset instructions will be sent."
      );
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Unable to process your request. Please try again."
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
        <div className="pointer-events-none absolute -bottom-20 -left-20 h-80 w-80 rounded-full bg-primary-400/20 blur-3xl" />

        <div className="relative">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary-600">
              <BriefcaseBusiness size={24} />
            </div>

            <div>
              <p className="text-lg font-bold">
                TTouch Careers
              </p>
              <p className="text-xs text-primary-200">
                Recruitment & Talent Management
              </p>
            </div>
          </div>

          <h1 className="mt-20 text-4xl font-bold leading-tight">
            Forgot your password?
            <span className="mt-2 block text-primary-300">
              We've got you covered.
            </span>
          </h1>

          <p className="mt-6 max-w-sm text-sm leading-7 text-slate-300">
            Recover access to your candidate account and
            continue exploring career opportunities with
            TTouch.
          </p>
        </div>

        <div className="relative space-y-5">
          <div className="flex items-center gap-3 text-sm text-slate-200">
            <CheckCircle2
              size={19}
              className="text-primary-300"
            />
            Request password reset instructions
          </div>

          <div className="flex items-center gap-3 text-sm text-slate-200">
            <CheckCircle2
              size={19}
              className="text-primary-300"
            />
            Create a new password
          </div>

          <div className="flex items-center gap-3 text-sm text-slate-200">
            <CheckCircle2
              size={19}
              className="text-primary-300"
            />
            Return to your candidate dashboard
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
            Account Recovery
          </p>

          <h2 className="mt-3 text-3xl font-bold tracking-tight text-slate-900">
            Reset your password
          </h2>

          <p className="mt-3 text-sm leading-7 text-slate-500">
            Enter the email address associated with your
            TTouch Careers account to request a password
            reset link.
          </p>
        </div>

        {submitted ? (
          <div className="space-y-6">
            <div
              role="status"
              className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6"
            >
              <CheckCircle2
                size={34}
                className="text-emerald-600"
              />

              <h3 className="mt-4 text-lg font-bold text-emerald-900">
                Check your email
              </h3>

              <p className="mt-3 text-sm leading-7 text-emerald-800">
                If an account exists for{" "}
                <span className="font-semibold break-all">
                  {email.trim().toLowerCase()}
                </span>
                , password reset instructions will be sent
                to that address.
              </p>

              <p className="mt-3 text-xs leading-6 text-emerald-700">
                Please also check your spam or junk folder.
              </p>
            </div>

            <button
              type="button"
              onClick={() => setSubmitted(false)}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-xl border border-primary-200 px-5 text-sm font-bold text-primary-700 hover:bg-primary-50"
            >
              Try Another Email
              <ArrowRight size={17} />
            </button>

            <Link
              href="/login"
              className="flex h-12 items-center justify-center gap-2 rounded-xl bg-primary-700 px-5 text-sm font-bold text-white hover:bg-primary-800"
            >
              <ArrowLeft size={17} />
              Back to Login
            </Link>
          </div>
        ) : (
          <form
            onSubmit={handleSubmit}
            className="space-y-6"
            noValidate
          >
            <div>
              <label
                htmlFor="forgot-email"
                className="mb-2 block text-sm font-semibold text-slate-700"
              >
                Email address
              </label>

              <div className="relative">
                <Mail
                  size={18}
                  className="pointer-events-none absolute left-4 top-3.5 text-slate-400"
                />

                <input
                  id="forgot-email"
                  type="email"
                  autoComplete="email"
                  placeholder="you@example.com"
                  required
                  value={email}
                  onChange={(event) =>
                    setEmail(event.target.value)
                  }
                  disabled={busy}
                  className="h-12 w-full rounded-xl border border-slate-200 bg-white pl-11 pr-4 text-sm text-slate-900 outline-none transition focus:border-primary-400 focus:ring-4 focus:ring-primary-50 disabled:bg-slate-50"
                />
              </div>

              <p className="mt-2 text-xs text-slate-500">
                Use the email address you registered with.
              </p>
            </div>

            <button
              type="submit"
              disabled={busy || !email.trim()}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary-700 px-5 text-sm font-bold text-white transition hover:bg-primary-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy ? (
                "Sending request..."
              ) : (
                <>
                  Send Reset Link
                  <ArrowRight size={18} />
                </>
              )}
            </button>

            <div className="border-t border-slate-100 pt-6 text-center">
              <Link
                href="/login"
                className="inline-flex items-center gap-2 text-sm font-semibold text-primary-700 hover:underline"
              >
                <ArrowLeft size={16} />
                Back to Login
              </Link>
            </div>
          </form>
        )}

        <div className="mt-8 flex items-center justify-center gap-2 text-xs text-slate-400">
          <ShieldCheck size={15} />
          Secure account recovery
        </div>
      </section>
    </div>
    </div>
  );
}
