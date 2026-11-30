
"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { request } from "@/lib/api";
import {
  BriefcaseBusiness,
  Building2,
  CalendarDays,
  Search,
  ArrowRight,
  RefreshCw,
  FilterX,
  Wallet,
  ChevronLeft,
  ChevronRight,
  AlertCircle,
  FileText,
} from "lucide-react";

type Job = {
  id: string;
  title: string;
  description: string;
  employmentType?: string | null;
  salaryMin?: number | null;
  salaryMax?: number | null;
  currency?: string | null;
  deadline: string;
  department?: {
    id: string;
    name: string;
  } | null;
};

const PAGE_SIZE = 6;

function stripHtml(value: string) {
  return value
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\s+/g, " ")
    .trim();
}

function formatDate(value: string) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Not specified";
  }

  return date.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function formatSalary(job: Job) {
  const currency = job.currency || "BDT";

  if (job.salaryMin == null && job.salaryMax == null) {
    return "Negotiable";
  }

  if (job.salaryMin != null && job.salaryMax != null) {
    return `${job.salaryMin.toLocaleString()} – ${job.salaryMax.toLocaleString()} ${currency}`;
  }

  if (job.salaryMin != null) {
    return `From ${job.salaryMin.toLocaleString()} ${currency}`;
  }

  return `Up to ${job.salaryMax?.toLocaleString()} ${currency}`;
}

export default function Jobs() {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [search, setSearch] = useState("");
  const [department, setDepartment] = useState("ALL");
  const [employmentType, setEmploymentType] = useState("ALL");
  const [page, setPage] = useState(1);

  useEffect(() => {
    let active = true;

    async function loadJobs() {
      try {
        setLoading(true);
        setError("");

        const result = await request<Job[]>("/jobs");

        if (active) {
          setJobs(result);
        }
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load available jobs."
          );
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void loadJobs();

    return () => {
      active = false;
    };
  }, []);

  const departments = useMemo(() => {
    return Array.from(
      new Set(
        jobs
          .map((job) => job.department?.name)
          .filter((name): name is string => Boolean(name))
      )
    ).sort();
  }, [jobs]);

  const employmentTypes = useMemo(() => {
    return Array.from(
      new Set(
        jobs
          .map((job) => job.employmentType)
          .filter((type): type is string => Boolean(type))
      )
    ).sort();
  }, [jobs]);

  const filteredJobs = useMemo(() => {
    const term = search.trim().toLowerCase();

    return jobs.filter((job) => {
      const searchableText = [
        job.title,
        stripHtml(job.description || ""),
        job.department?.name || "",
        job.employmentType || "",
      ]
        .join(" ")
        .toLowerCase();

      const matchesSearch = searchableText.includes(term);

      const matchesDepartment =
        department === "ALL" ||
        job.department?.name === department;

      const matchesEmployment =
        employmentType === "ALL" ||
        job.employmentType === employmentType;

      return (
        matchesSearch &&
        matchesDepartment &&
        matchesEmployment
      );
    });
  }, [jobs, search, department, employmentType]);

  useEffect(() => {
    setPage(1);
  }, [search, department, employmentType]);

  const totalPages = Math.max(
    1,
    Math.ceil(filteredJobs.length / PAGE_SIZE)
  );

  const currentPage = Math.min(page, totalPages);

  const visibleJobs = filteredJobs.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE
  );

  const hasFilters =
    search !== "" ||
    department !== "ALL" ||
    employmentType !== "ALL";

  function clearFilters() {
    setSearch("");
    setDepartment("ALL");
    setEmploymentType("ALL");
    setPage(1);
  }

  return (
    <div className="mx-auto max-w-6xl space-y-8 pb-12">
      <section className="relative overflow-hidden rounded-3xl bg-slate-950 px-5 py-8 text-white sm:px-6 sm:py-10 md:px-10 md:py-14">
        <div className="pointer-events-none absolute -right-12 -top-24 h-72 w-72 rounded-full bg-primary-500/20 blur-3xl" />

        <div className="relative">
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-4 py-2 text-xs font-semibold text-primary-200">
            <BriefcaseBusiness size={15} />
            TTouch Careers
          </div>

          <h1 className="text-3xl font-bold tracking-tight md:text-5xl">
            Find your next opportunity.
          </h1>

          <p className="mt-4 max-w-2xl text-sm leading-7 text-slate-300 md:text-base">
            Explore open positions, discover opportunities
            across our departments, and take the next step
            in your career.
          </p>

          <div className="mt-7 flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-2 text-sm text-slate-200">
              <BriefcaseBusiness size={17} />
              {loading
                ? "Loading positions..."
                : `${jobs.length} open ${
                    jobs.length === 1 ? "position" : "positions"
                  }`}
            </span>

            <Link
              href="/talent-pool"
              className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-sm font-semibold hover:bg-white/20"
            >
              <FileText size={16} />
              Join our talent pool
              <ArrowRight size={15} />
            </Link>
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm md:p-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Explore positions
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Search and filter available opportunities.
            </p>
          </div>

          {hasFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-primary-700 hover:bg-primary-50"
            >
              <FilterX size={16} />
              Clear filters
            </button>
          )}
        </div>

        <div className="grid gap-4 md:grid-cols-12">
          <label className="block md:col-span-6">
            <span className="mb-2 block text-xs font-bold uppercase tracking-wide text-slate-500">
              Search jobs
            </span>

            <span className="relative block">
              <Search
                size={18}
                className="pointer-events-none absolute left-3 top-3.5 text-slate-400"
              />

              <input
                value={search}
                onChange={(event) =>
                  setSearch(event.target.value)
                }
                placeholder="Job title, skills, department..."
                className="h-11 w-full rounded-xl border border-slate-200 bg-white pl-10 pr-3 text-sm outline-none focus:border-primary-400 focus:ring-4 focus:ring-primary-50"
              />
            </span>
          </label>

          <label className="block md:col-span-3">
            <span className="mb-2 block text-xs font-bold uppercase tracking-wide text-slate-500">
              Department
            </span>

            <select
              value={department}
              onChange={(event) =>
                setDepartment(event.target.value)
              }
              className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-primary-400"
            >
              <option value="ALL">All departments</option>

              {departments.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>

          <label className="block md:col-span-3">
            <span className="mb-2 block text-xs font-bold uppercase tracking-wide text-slate-500">
              Employment type
            </span>

            <select
              value={employmentType}
              onChange={(event) =>
                setEmploymentType(event.target.value)
              }
              className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-primary-400"
            >
              <option value="ALL">All types</option>

              {employmentTypes.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>

      {error && (
        <div className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-700">
          <AlertCircle size={20} />
          <div>
            <p className="font-semibold">
              Unable to load jobs
            </p>
            <p className="mt-1">{error}</p>
          </div>
        </div>
      )}

      {loading ? (
        <div className="grid gap-5 md:grid-cols-2">
          {Array.from({ length: 4 }).map((_, index) => (
            <div
              key={index}
              className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-slate-100"
            />
          ))}
        </div>
      ) : !error && filteredJobs.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white px-6 py-14 text-center shadow-sm">
          <BriefcaseBusiness
            size={40}
            className="mx-auto text-slate-300"
          />

          <h2 className="mt-4 text-xl font-bold text-slate-900">
            {jobs.length === 0
              ? "No open positions right now"
              : "No matching positions"}
          </h2>

          <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-slate-500">
            {jobs.length === 0
              ? "We don't have any active vacancies at the moment. You can still submit your CV for future opportunities."
              : "Try changing your search or filters to discover more opportunities."}
          </p>

          {jobs.length === 0 ? (
            <Link
              href="/talent-pool"
              className="mt-6 inline-flex items-center gap-2 rounded-xl bg-primary-700 px-5 py-3 text-sm font-semibold text-white hover:bg-primary-800"
            >
              <FileText size={17} />
              Submit your CV
            </Link>
          ) : (
            <button
              type="button"
              onClick={clearFilters}
              className="mt-6 rounded-xl bg-primary-700 px-5 py-3 text-sm font-semibold text-white"
            >
              Reset filters
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-slate-900">
              Available Opportunities
            </h2>

            <p className="text-sm text-slate-500">
              {filteredJobs.length}{" "}
              {filteredJobs.length === 1
                ? "position"
                : "positions"}
            </p>
          </div>

          <div className="grid gap-5 md:grid-cols-2">
            {visibleJobs.map((job) => (
              <article
                key={job.id}
                className="flex h-full flex-col rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition hover:border-primary-200 hover:shadow-md"
              >
                <div className="mb-4 flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2 text-xs font-semibold text-primary-700">
                    <Building2 size={15} />
                    {job.department?.name || "General"}
                  </div>

                  <span className="rounded-full bg-primary-50 px-3 py-1 text-xs font-semibold text-primary-700">
                    {job.employmentType || "Full Time"}
                  </span>
                </div>

                <h3 className="text-xl font-bold text-slate-900">
                  {job.title}
                </h3>

                <p className="mt-3 line-clamp-3 min-h-[66px] text-sm leading-6 text-slate-600">
                  {stripHtml(job.description || "")}
                </p>

                <div className="mt-5 space-y-3 border-t border-slate-100 pt-5">
                  <p className="flex items-center gap-2 text-sm text-slate-600">
                    <CalendarDays
                      size={17}
                      className="text-slate-400"
                    />
                    Deadline: {formatDate(job.deadline)}
                  </p>

                  <p className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                    <Wallet
                      size={17}
                      className="text-slate-400"
                    />
                    {formatSalary(job)}
                  </p>
                </div>

                <Link
                  href={`/jobs/${encodeURIComponent(job.id)}`}
                  className="mt-6 inline-flex items-center justify-center gap-2 rounded-xl bg-primary-700 px-5 py-3 text-sm font-semibold text-white transition hover:bg-primary-800"
                >
                  View & Apply
                  <ArrowRight size={17} />
                </Link>
              </article>
            ))}
          </div>

          {totalPages > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white px-5 py-4">
              <p className="text-sm text-slate-500">
                Showing{" "}
                {(currentPage - 1) * PAGE_SIZE + 1}–
                {Math.min(
                  currentPage * PAGE_SIZE,
                  filteredJobs.length
                )}{" "}
                of {filteredJobs.length}
              </p>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  disabled={currentPage <= 1}
                  onClick={() =>
                    setPage((previous) =>
                      Math.max(1, previous - 1)
                    )
                  }
                  className="rounded-lg border border-slate-200 p-2 disabled:opacity-40"
                  aria-label="Previous page"
                >
                  <ChevronLeft size={18} />
                </button>

                <span className="text-sm font-semibold text-slate-700">
                  Page {currentPage} of {totalPages}
                </span>

                <button
                  type="button"
                  disabled={currentPage >= totalPages}
                  onClick={() =>
                    setPage((previous) =>
                      Math.min(totalPages, previous + 1)
                    )
                  }
                  className="rounded-lg border border-slate-200 p-2 disabled:opacity-40"
                  aria-label="Next page"
                >
                  <ChevronRight size={18} />
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
