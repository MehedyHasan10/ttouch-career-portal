"use client";

import { useSession } from "@/lib/session";
import PageHeader from "@/components/candidate/PageHeader";
import ChangePasswordForm from "@/components/ChangePasswordForm";
import { ThemeCards } from "@/components/theme/ThemePicker";

export default function Settings() {
  const { user } = useSession();

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Settings" description="Manage your account, appearance and security." />

      <section className="mb-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <h2 className="text-lg font-bold text-slate-900">Account</h2>
        <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-[140px_1fr]">
          <dt className="text-slate-500">Signed in as</dt>
          <dd className="break-all font-medium text-slate-800">{user?.email}</dd>
          <dt className="text-slate-500">Account type</dt>
          <dd className="font-medium text-slate-800">Candidate</dd>
        </dl>
        <p className="mt-4 text-xs text-slate-500">
          For your security, your account can be signed in on one device at a time. Signing
          in somewhere else signs you out here.
        </p>
      </section>

      <section className="mb-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <h2 className="text-lg font-bold text-slate-900">Appearance</h2>
        <p className="mb-4 mt-1 text-sm text-slate-500">Saved to your account and applied instantly.</p>
        <ThemeCards />
      </section>

      <ChangePasswordForm />
    </div>
  );
}
