import type { ReactNode } from "react";
import { statusTone } from "@/lib/statusColors";

export type Item = Record<string, any>;
export const applicationStatuses = [
  "APPLIED",
  "SHORTLISTED",
  "EXAM_INVITED",
  "EXAM_COMPLETED",
  "EXAM_PASSED",
  "EXAM_FAILED",
  "INTERVIEW",
  "REJECTED",
  "HIRED",
];
export const jobStatuses = ["DRAFT", "PUBLISHED", "CLOSED"];
export const input =
  "w-full min-w-0 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-100";
export const button =
  "inline-flex items-center justify-center rounded-xl bg-primary-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-800 disabled:opacity-50";
export const secondary =
  "inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50";
export const label = "flex flex-col gap-1.5 text-sm font-medium text-slate-700";

export function Panel({
  title,
  subtitle,
  children,
  action,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm md:p-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">{title}</h2>
          {subtitle && (
            <p className="mt-1 text-sm text-slate-500">{subtitle}</p>
          )}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}
export function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-slate-200 p-10 text-center text-sm text-slate-500">
      {children}
    </div>
  );
}
export function Status({ value }: { value: string }) {
  const tone = statusTone(value);
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${tone.badge}`}
    >
      <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${tone.dot}`} />
      {value.replaceAll("_", " ")}
    </span>
  );
}
