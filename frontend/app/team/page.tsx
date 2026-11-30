
"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BriefcaseBusiness,
  ChevronDown,
  UsersRound,
  UserRound,
  AlertCircle,
} from "lucide-react";
import { request, mediaUrl } from "@/lib/api";

type TeamMember = {
  id: string;
  name: string;
  designation: string;
  bio?: string | null;
  imageUrl?: string | null;
};

// Shows the first two lines of a bio, with a toggle only when it is longer.
function MemberBio({ text }: { text: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [overflows, setOverflows] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const measure = () => {
      if (!expanded) setOverflows(el.scrollHeight > el.clientHeight + 1);
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [text, expanded]);

  return (
    <div className="w-full">
      <p
        ref={ref}
        className={`text-sm leading-7 text-slate-600 ${
          expanded ? "" : "line-clamp-2"
        }`}
      >
        {text}
      </p>

      {(overflows || expanded) && (
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          aria-expanded={expanded}
          className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-primary-700 hover:text-primary-900"
        >
          {expanded ? "Show less" : "Show more"}
          <ChevronDown
            size={14}
            className={`transition-transform ${expanded ? "rotate-180" : ""}`}
          />
        </button>
      )}
    </div>
  );
}

export default function Team() {
  const [team, setTeam] = useState<TeamMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function loadTeam() {
      try {
        setLoading(true);
        setError("");

        const result = await request<TeamMember[]>("/team");

        if (active) {
          setTeam(result);
        }
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load team profiles."
          );
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void loadTeam();

    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="mx-auto max-w-6xl space-y-8 pb-12">
      <section className="relative overflow-hidden rounded-3xl bg-slate-950 px-5 py-8 text-white sm:px-7 sm:py-10 md:px-10 md:py-14">
        <div className="pointer-events-none absolute -right-16 -top-20 h-72 w-72 rounded-full bg-primary-500/20 blur-3xl" />

        <div className="relative max-w-2xl">
          <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-4 py-2 text-xs font-semibold text-primary-200">
            <UsersRound size={15} />
            TTouch Careers
          </div>

          <h1 className="text-3xl font-bold tracking-tight md:text-5xl">
            Meet Our Team
          </h1>

          <p className="mt-5 text-sm leading-7 text-slate-300 md:text-base">
            Get to know the people behind TTouch. Our team
            brings together diverse skills, experience, and
            a shared commitment to excellence.
          </p>

          <div className="mt-7 flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-2 text-sm text-slate-200">
              <UsersRound size={17} />
              {loading
                ? "Loading team members..."
                : `${team.length} team ${
                    team.length === 1 ? "member" : "members"
                  }`}
            </span>

            <Link
              href="/jobs"
              className="inline-flex items-center gap-2 text-sm font-semibold text-primary-200 hover:text-white"
            >
              Explore career opportunities
              <ArrowRight size={16} />
            </Link>
          </div>
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-700"
        >
          <AlertCircle size={20} className="shrink-0" />
          <div>
            <p className="font-semibold">
              Unable to load team profiles
            </p>
            <p className="mt-1">{error}</p>
          </div>
        </div>
      )}

      {loading ? (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, index) => (
            <div
              key={index}
              className="h-80 animate-pulse rounded-2xl border border-slate-200 bg-slate-100"
            />
          ))}
        </div>
      ) : !error && team.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white px-6 py-16 text-center shadow-sm">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-primary-50 text-primary-700">
            <UsersRound size={30} />
          </div>

          <h2 className="mt-5 text-xl font-bold text-slate-900">
            Team profiles coming soon
          </h2>

          <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-slate-500">
            We're preparing introductions to the people who
            make TTouch what it is. Check back soon.
          </p>

          <Link
            href="/jobs"
            className="mt-6 inline-flex items-center gap-2 rounded-xl bg-primary-700 px-5 py-3 text-sm font-semibold text-white hover:bg-primary-800"
          >
            <BriefcaseBusiness size={17} />
            Explore Jobs
          </Link>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold text-slate-900">
                The People Behind TTouch
              </h2>

              <p className="mt-2 text-sm text-slate-500">
                Meet the professionals who help drive our
                organization forward.
              </p>
            </div>

            <span className="rounded-full bg-primary-50 px-4 py-2 text-xs font-semibold text-primary-700">
              {team.length} Team Members
            </span>
          </div>

          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {team.map((member) => (
              <article
                key={member.id}
                className="group flex h-full flex-col items-center rounded-2xl border border-slate-200 bg-white px-6 py-8 text-center shadow-sm transition hover:border-primary-200 hover:shadow-md"
              >
                <div className="relative mb-5">
                  {member.imageUrl ? (
                    <img
                      src={mediaUrl(member.imageUrl)}
                      alt={member.name}
                      loading="lazy"
                      className="h-28 w-28 rounded-full border-4 border-primary-50 object-cover shadow-sm"
                    />
                  ) : (
                    <div className="flex h-28 w-28 items-center justify-center rounded-full border-4 border-primary-50 bg-primary-100 text-4xl font-bold text-primary-700">
                      {member.name?.trim().charAt(0).toUpperCase() || (
                        <UserRound size={40} />
                      )}
                    </div>
                  )}

                  <span className="absolute bottom-1 right-1 h-5 w-5 rounded-full border-4 border-white bg-primary-500" />
                </div>

                <h3 className="text-xl font-bold text-slate-900">
                  {member.name}
                </h3>

                <p className="mt-2 text-sm font-semibold text-primary-700">
                  {member.designation}
                </p>

                <div className="my-5 h-px w-12 bg-primary-100" />

                <MemberBio
                  text={
                    member.bio?.trim() ||
                    "Proud to be part of the TTouch team."
                  }
                />
              </article>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
