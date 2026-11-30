"use client";
import type { ReactNode } from "react";
import type { Item } from "./ui";
export default function AdminGate({
  loading,
  user,
  children,
}: {
  loading: boolean;
  user: Item | null;
  children: ReactNode;
}) {
  if (loading)
    return (
      <div className="rounded-xl bg-white p-8 text-slate-600">
        Loading recruitment data…
      </div>
    );
  if (!user || !["ADMIN", "HR", "REVIEWER"].includes(user.role))
    return (
      <div className="rounded-xl bg-white p-8 text-slate-600">
        Admin, HR or Reviewer access required.{" "}
        <a className="text-primary-700 underline" href="/login">
          Sign in
        </a>
      </div>
    );
  return <>{children}</>;
}
