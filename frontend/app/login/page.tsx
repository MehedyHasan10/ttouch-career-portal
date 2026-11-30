
"use client";

import { Suspense, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import toast from "react-hot-toast";
import { LOGIN_NOTICE_KEY, post, request } from "@/lib/api";
import { loadPendingApplication, safeNextPath } from "@/lib/pendingApplication";
import { useSession } from "@/lib/session";
import {
  BriefcaseBusiness,
  Eye,
  EyeOff,
  LockKeyhole,
  Mail,
  ArrowRight,
  ShieldCheck,
  CheckCircle2,
} from "lucide-react";

type AuthUser = {
  id: string;
  name: string;
  email: string;
  role: string;
};

type MeResponse = {
  user: AuthUser;
};

export default function Login() {
  return (
    <Suspense fallback={null}>
      <LoginForm />
    </Suspense>
  );
}

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { refresh } = useSession();
  const next = safeNextPath(searchParams.get("next"));
  const fromApply = searchParams.get("from") === "apply";
  const registerHref = next
    ? `/register?next=${encodeURIComponent(next)}${fromApply ? "&from=apply" : ""}`
    : "/register";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  // Why the previous session ended (another device, suspension), if known.
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(LOGIN_NOTICE_KEY);
      if (saved) {
        setNotice(saved);
        sessionStorage.removeItem(LOGIN_NOTICE_KEY);
      }
    } catch {
      // Storage unavailable; nothing to show.
    }
  }, []);

  // Prefill the email entered on a pending job application.
  useEffect(() => {
    if (!fromApply) return;
    loadPendingApplication()
      .then((pending) => {
        if (pending?.email) setEmail((current) => current || pending.email);
      })
      .catch(() => {});
  }, [fromApply]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (busy) return;

    if (!email.trim() || !password) {
      toast.error("Please enter your email and password");
      return;
    }

    setBusy(true);

    try {
      await post("/auth/login", {
        email: email.trim().toLowerCase(),
        password,
      });

      const result = await request<MeResponse>("/auth/me");

      // Update the shared session before navigating so the layout is ready.
      await refresh();

      toast.success("Welcome back!");

      const role = result.user?.role;

      if (["ADMIN", "HR", "REVIEWER"].includes(role)) {
        router.replace("/admin");
      } else if (next) {
        router.replace(next);
      } else {
        router.replace("/dashboard");
      }

      router.refresh();
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Unable to sign in. Please try again.",
        { id: "login-error" }
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    // Fills the shell's content area (its min-height minus vertical padding)
    // so the card sits in the middle of the screen.
    <div className="flex min-h-[calc(100vh-188px)] items-center sm:min-h-[calc(100vh-204px)]">
    <div className="mx-auto grid w-full max-w-5xl overflow-hidden rounded-2xl sm:rounded-3xl lg:min-h-[650px] border border-slate-200 bg-white shadow-xl shadow-slate-200/50 lg:grid-cols-2">
      <section className="relative hidden flex-col justify-between overflow-hidden bg-slate-950 p-10 text-white lg:flex">
        <div className="pointer-events-none absolute -right-20 -top-20 h-80 w-80 rounded-full bg-primary-500/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-20 -left-20 h-80 w-80 rounded-full bg-primary-400/20 blur-3xl" />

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
            Your career journey
            <span className="block text-primary-300">
              starts here.
            </span>
          </h1>

          <p className="mt-6 max-w-sm text-sm leading-7 text-slate-300">
            Discover opportunities, manage your applications,
            and stay connected with the TTouch recruitment team.
          </p>
        </div>

        <div className="relative space-y-5">
          <div className="flex items-center gap-3 text-sm text-slate-200">
            <CheckCircle2
              size={19}
              className="text-primary-300"
            />
            Discover career opportunities
          </div>

          <div className="flex items-center gap-3 text-sm text-slate-200">
            <CheckCircle2
              size={19}
              className="text-primary-300"
            />
            Track your job applications
          </div>

          <div className="flex items-center gap-3 text-sm text-slate-200">
            <CheckCircle2
              size={19}
              className="text-primary-300"
            />
            Build your candidate profile
          </div>

          <div className="border-t border-white/10 pt-6 text-xs text-slate-400">
            © TTouch Career Portal
          </div>
        </div>
      </section>

      <section className="flex flex-col justify-center px-5 py-8 sm:px-12 sm:py-12 lg:px-14">
        <div className="mb-8">
          <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-xl bg-primary-50 text-primary-700 lg:hidden">
            <BriefcaseBusiness size={24} />
          </div>

          <p className="text-xs font-bold uppercase tracking-widest text-primary-700">
            Secure sign in
          </p>

          <h2 className="mt-3 text-3xl font-bold tracking-tight text-slate-900">
            Welcome back
          </h2>

          <p className="mt-3 text-sm text-slate-500">
            Enter your credentials to access your account.
          </p>
        </div>

        {notice && (
          <div role="alert" className="mb-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
            {notice}
          </div>
        )}

        {fromApply && (
          <div className="mb-6 rounded-xl border border-primary-200 bg-primary-50 p-4 text-sm text-primary-800">
            Your details are saved. Sign in, or{" "}
            <Link href={registerHref} className="font-bold underline">
              create an account
            </Link>
            , and we&apos;ll submit it for you.
          </div>
        )}

        <form onSubmit={submit} className="space-y-5">
          <div>
            <label
              htmlFor="login-email"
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
                id="login-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(event) =>
                  setEmail(event.target.value)
                }
                placeholder="you@example.com"
                className="h-12 w-full rounded-xl border border-slate-200 bg-white pl-11 pr-4 text-sm text-slate-900 outline-none transition focus:border-primary-400 focus:ring-4 focus:ring-primary-50"
              />
            </div>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between gap-3">
              <label
                htmlFor="login-password"
                className="text-sm font-semibold text-slate-700"
              >
                Password
              </label>

              <Link
                href="/forgot-password"
                className="text-xs font-semibold text-primary-700 hover:underline"
              >
                Forgot password?
              </Link>
            </div>

            <div className="relative">
              <LockKeyhole
                size={18}
                className="pointer-events-none absolute left-4 top-3.5 text-slate-400"
              />

              <input
                id="login-password"
                type={showPassword ? "text" : "password"}
                required
                autoComplete="current-password"
                value={password}
                onChange={(event) =>
                  setPassword(event.target.value)
                }
                placeholder="Enter your password"
                className="h-12 w-full rounded-xl border border-slate-200 bg-white pl-11 pr-12 text-sm text-slate-900 outline-none transition focus:border-primary-400 focus:ring-4 focus:ring-primary-50"
              />

              <button
                type="button"
                onClick={() =>
                  setShowPassword((previous) => !previous)
                }
                className="absolute right-3 top-3 rounded-lg p-1 text-slate-500 hover:text-primary-700"
                aria-label={
                  showPassword
                    ? "Hide password"
                    : "Show password"
                }
              >
                {showPassword ? (
                  <EyeOff size={19} />
                ) : (
                  <Eye size={19} />
                )}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={busy}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary-700 px-5 text-sm font-bold text-white transition hover:bg-primary-800 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {busy ? (
              "Signing in..."
            ) : (
              <>
                Sign in
                <ArrowRight size={18} />
              </>
            )}
          </button>
        </form>

        <div className="mt-7 border-t border-slate-100 pt-6 text-center">
          <p className="text-sm text-slate-500">
            Don't have an account?{" "}
            <Link
              href={registerHref}
              className="font-bold text-primary-700 hover:underline"
            >
              Create an account
            </Link>
          </p>
        </div>

        <div className="mt-8 flex items-center justify-center gap-2 text-xs text-slate-400">
          <ShieldCheck size={15} />
          Secure access to your career account
        </div>
      </section>
    </div>
    </div>
  );
}
