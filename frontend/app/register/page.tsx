
"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import toast from "react-hot-toast";
import { post } from "@/lib/api";
import ProfilePhotoInput from "@/components/ProfilePhotoInput";
import SuccessJourney from "@/components/auth/SuccessJourney";
import { useSession } from "@/lib/session";
import {
  loadPendingApplication,
  safeNextPath,
  type PendingApplication,
} from "@/lib/pendingApplication";
import {
  BriefcaseBusiness,
  UserRound,
  Mail,
  LockKeyhole,
  Eye,
  EyeOff,
  ArrowRight,
  ShieldCheck,
  CheckCircle2,
} from "lucide-react";

const schema = z
  .object({
    name: z.string().trim().min(2, "Enter your full name"),
    email: z.string().trim().email("Enter a valid email"),
    password: z
      .string()
      .min(8, "Use at least 8 characters"),
    confirmPassword: z.string().min(1, "Confirm your password"),
    imageUrl: z.string().min(1, "Profile photo is required"),
  })
  .refine(
    (data) => data.password === data.confirmPassword,
    {
      message: "Passwords do not match",
      path: ["confirmPassword"],
    }
  );

type RegisterForm = z.infer<typeof schema>;

const PHONE_PATTERN = /^\+?[0-9\s\-()]{7,20}$/;

// Only forward values the API will accept, so a bad draft never blocks sign-up.
function profileFromPending(data: PendingApplication | null) {
  if (!data) return {};
  const year = Number(data.passingYear);
  return {
    ...(PHONE_PATTERN.test(data.phone.trim()) ? { phone: data.phone.trim() } : {}),
    ...(data.skills.length ? { skills: data.skills.slice(0, 30) } : {}),
    ...(data.lastDegree.trim().length >= 2 ? { lastDegree: data.lastDegree.trim() } : {}),
    ...(year >= 1950 && year <= new Date().getFullYear() + 6 ? { passingYear: year } : {}),
  };
}

export default function Register() {
  return (
    <Suspense fallback={null}>
      <RegisterForm />
    </Suspense>
  );
}

function RegisterForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { refresh } = useSession();
  const next = safeNextPath(searchParams.get("next"));
  const fromApply = searchParams.get("from") === "apply";
  const loginHref = next
    ? `/login?next=${encodeURIComponent(next)}${fromApply ? "&from=apply" : ""}`
    : "/login";

  // Details from an application started before sign-up, reused for the profile.
  const pending = useRef<PendingApplication | null>(null);
  const [prefilled, setPrefilled] = useState(false);

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] =
    useState(false);

  const {
    register,
    control,
    handleSubmit,
    getValues,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<RegisterForm>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: "",
      email: "",
      password: "",
      confirmPassword: "",
      imageUrl: "",
    },
  });

  useEffect(() => {
    if (!fromApply) return;
    loadPendingApplication()
      .then((data) => {
        if (!data) return;
        pending.current = data;
        const current = getValues();
        reset({
          ...current,
          name: current.name || data.name,
          email: current.email || data.email,
        });
        setPrefilled(Boolean(data.name || data.email));
      })
      .catch(() => {});
  }, [fromApply, getValues, reset]);

  async function submit(data: RegisterForm) {
    try {
      await post("/auth/register", {
        name: data.name.trim(),
        email: data.email.trim().toLowerCase(),
        password: data.password,
        imageUrl: data.imageUrl,
        ...profileFromPending(pending.current),
      });

      await refresh();

      toast.success("Account created successfully");

      // Registration establishes an authenticated session.
      router.replace(next || "/dashboard");
      router.refresh();
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Unable to create account. Please try again.",
        { id: "register-error" }
      );
    }
  }

  return (
    // Fills the shell's content area (its min-height minus vertical padding)
    // so the card sits in the middle of the screen, like the login page.
    <div className="flex min-h-[calc(100vh-188px)] items-center sm:min-h-[calc(100vh-204px)]">
    <div className="mx-auto grid w-full max-w-5xl overflow-hidden rounded-2xl sm:rounded-3xl lg:min-h-[680px] border border-slate-200 bg-white shadow-xl shadow-slate-200/50 lg:grid-cols-2">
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
              <p className="text-lg font-bold">TTouch Careers</p>
              <p className="text-xs text-primary-200">
                Recruitment & Talent Management
              </p>
            </div>
          </div>

          <h1 className="mt-14 text-4xl font-bold leading-tight">
            Build your future
            <span className="block text-primary-300">
              with TTouch.
            </span>
          </h1>

          <p className="mt-6 max-w-sm text-sm leading-7 text-slate-300">
            Create your candidate account to discover career
            opportunities, submit applications, and follow
            your recruitment journey.
          </p>
        </div>

        <div className="relative my-8">
          <SuccessJourney />
        </div>

        <div className="relative space-y-5">
          <div className="flex items-center gap-3 text-sm text-slate-200">
            <CheckCircle2
              size={19}
              className="text-primary-300"
            />
            Explore available job opportunities
          </div>

          <div className="flex items-center gap-3 text-sm text-slate-200">
            <CheckCircle2
              size={19}
              className="text-primary-300"
            />
            Upload and manage your CV
          </div>

          <div className="flex items-center gap-3 text-sm text-slate-200">
            <CheckCircle2
              size={19}
              className="text-primary-300"
            />
            Track your recruitment progress
          </div>

          <div className="border-t border-white/10 pt-6 text-xs text-slate-400">
            © TTouch Career Portal
          </div>
        </div>
      </section>

      {/* REGISTRATION FORM */}
      <section className="flex flex-col justify-center px-5 py-8 sm:px-12 sm:py-12 lg:px-14">
        <div className="mb-8">
          <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-xl bg-primary-50 text-primary-700 lg:hidden">
            <BriefcaseBusiness size={24} />
          </div>

          <p className="text-xs font-bold uppercase tracking-widest text-primary-700">
            Candidate Registration
          </p>

          <h2 className="mt-3 text-3xl font-bold tracking-tight text-slate-900">
            Create your account
          </h2>

          <p className="mt-3 text-sm text-slate-500">
            Join TTouch Careers and take the next step in
            your professional journey.
          </p>
        </div>

        {fromApply && (
          <div className="mb-6 rounded-xl border border-primary-200 bg-primary-50 p-4 text-sm text-primary-800">
            {prefilled
              ? "We've used the details from your application. Just add a profile photo and password, and we'll submit your application."
              : "Create your account and we'll submit your saved application."}
          </div>
        )}

        <form
          onSubmit={handleSubmit(submit)}
          className="space-y-5"
          noValidate
        >
          <Controller
            control={control}
            name="imageUrl"
            render={({ field }) => (
              <ProfilePhotoInput
                value={field.value}
                onChange={field.onChange}
                error={errors.imageUrl?.message}
              />
            )}
          />

          {/* FULL NAME */}
          <div>
            <label
              htmlFor="register-name"
              className="mb-2 block text-sm font-semibold text-slate-700"
            >
              Full name
            </label>

            <div className="relative">
              <UserRound
                size={18}
                className="pointer-events-none absolute left-4 top-3.5 text-slate-400"
              />

              <input
                id="register-name"
                type="text"
                autoComplete="name"
                placeholder="Enter your full name"
                aria-invalid={Boolean(errors.name)}
                {...register("name")}
                className="h-12 w-full rounded-xl border border-slate-200 bg-white pl-11 pr-4 text-sm text-slate-900 outline-none transition focus:border-primary-400 focus:ring-4 focus:ring-primary-50"
              />
            </div>

            {errors.name && (
              <p className="mt-2 text-xs text-rose-600">
                {errors.name.message}
              </p>
            )}
          </div>

          {/* EMAIL */}
          <div>
            <label
              htmlFor="register-email"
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
                id="register-email"
                type="email"
                autoComplete="email"
                placeholder="you@example.com"
                aria-invalid={Boolean(errors.email)}
                {...register("email")}
                className="h-12 w-full rounded-xl border border-slate-200 bg-white pl-11 pr-4 text-sm text-slate-900 outline-none transition focus:border-primary-400 focus:ring-4 focus:ring-primary-50"
              />
            </div>

            {errors.email && (
              <p className="mt-2 text-xs text-rose-600">
                {errors.email.message}
              </p>
            )}
          </div>

          {/* PASSWORD */}
          <div>
            <label
              htmlFor="register-password"
              className="mb-2 block text-sm font-semibold text-slate-700"
            >
              Password
            </label>

            <div className="relative">
              <LockKeyhole
                size={18}
                className="pointer-events-none absolute left-4 top-3.5 text-slate-400"
              />

              <input
                id="register-password"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                placeholder="Minimum 8 characters"
                aria-invalid={Boolean(errors.password)}
                {...register("password")}
                className="h-12 w-full rounded-xl border border-slate-200 bg-white pl-11 pr-12 text-sm text-slate-900 outline-none transition focus:border-primary-400 focus:ring-4 focus:ring-primary-50"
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

            {errors.password && (
              <p className="mt-2 text-xs text-rose-600">
                {errors.password.message}
              </p>
            )}
          </div>

          {/* CONFIRM PASSWORD */}
          <div>
            <label
              htmlFor="register-confirm-password"
              className="mb-2 block text-sm font-semibold text-slate-700"
            >
              Confirm password
            </label>

            <div className="relative">
              <LockKeyhole
                size={18}
                className="pointer-events-none absolute left-4 top-3.5 text-slate-400"
              />

              <input
                id="register-confirm-password"
                type={
                  showConfirmPassword ? "text" : "password"
                }
                autoComplete="new-password"
                placeholder="Re-enter your password"
                aria-invalid={Boolean(
                  errors.confirmPassword
                )}
                {...register("confirmPassword")}
                className="h-12 w-full rounded-xl border border-slate-200 bg-white pl-11 pr-12 text-sm text-slate-900 outline-none transition focus:border-primary-400 focus:ring-4 focus:ring-primary-50"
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
                    ? "Hide confirm password"
                    : "Show confirm password"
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

            {errors.confirmPassword && (
              <p className="mt-2 text-xs text-rose-600">
                {errors.confirmPassword.message}
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary-700 px-5 text-sm font-bold text-white transition hover:bg-primary-800 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSubmitting ? (
              "Creating account..."
            ) : (
              <>
                Create Account
                <ArrowRight size={18} />
              </>
            )}
          </button>
        </form>

        <div className="mt-7 border-t border-slate-100 pt-6 text-center">
          <p className="text-sm text-slate-500">
            Already have an account?{" "}
            <Link
              href={loginHref}
              className="font-bold text-primary-700 hover:underline"
            >
              Sign in
            </Link>
          </p>
        </div>

        <div className="mt-8 flex items-center justify-center gap-2 text-xs text-slate-400">
          <ShieldCheck size={15} />
          Secure candidate registration
        </div>
      </section>
    </div>
    </div>
  );
}
