
import Link from "next/link";
import {
  ArrowRight,
  BriefcaseBusiness,
  FileText,
  ClipboardCheck,
  CalendarCheck,
  UsersRound,
  CheckCircle2,
  Sparkles,
} from "lucide-react";

const features = [
  {
    title: "Find a role",
    description:
      "Explore available positions across our departments and discover the right opportunity for your skills.",
    icon: BriefcaseBusiness,
    number: "01",
  },
  {
    title: "Apply with your CV",
    description:
      "Submit your application online, upload your CV, and share your professional experience with us.",
    icon: FileText,
    number: "02",
  },
  {
    title: "Track your progress",
    description:
      "Stay informed about application updates, online assessments, and interview invitations.",
    icon: ClipboardCheck,
    number: "03",
  },
];

export default function Home() {
  return (
    <div className="mx-auto max-w-6xl space-y-8 pb-12 sm:space-y-12">
      {/* HERO */}
      <section className="relative overflow-hidden rounded-3xl bg-slate-950 px-5 py-10 text-white sm:px-7 sm:py-14 md:px-14 md:py-20">
        <div className="pointer-events-none absolute -right-20 -top-24 h-96 w-96 rounded-full bg-primary-500/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 left-20 h-72 w-72 rounded-full bg-primary-400/10 blur-3xl" />

        <div className="relative max-w-3xl">
          <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-[11px] font-bold uppercase tracking-widest sm:mb-7 sm:px-4 sm:py-2 sm:text-xs text-primary-200">
            <Sparkles size={15} />
            Welcome to TTouch Careers
          </div>

          <h1 className="text-[2.15rem] font-extrabold leading-tight tracking-tight sm:text-4xl md:text-6xl">
            Grow your career
            <span className="block text-primary-300">
              with TTouch.
            </span>
          </h1>

          <p className="mt-5 max-w-2xl text-base leading-7 text-slate-300 sm:mt-7 sm:leading-8 md:text-lg">
            Discover exciting career opportunities, connect
            with our recruitment team, and take the next
            step toward your professional future.
          </p>

          <div className="mt-8 flex flex-col gap-3 sm:mt-9 sm:flex-row sm:flex-wrap">
            <Link
              href="/jobs"
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary-600 px-6 py-3.5 text-sm font-bold text-white transition hover:bg-primary-700"
            >
              Explore Open Positions
              <ArrowRight size={18} />
            </Link>

            <Link
              href="/talent-pool"
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/25 bg-white/10 px-6 py-3.5 text-sm font-bold text-white transition hover:bg-white/20"
            >
              <FileText size={18} />
              Join Our Talent Pool
            </Link>
          </div>

          <div className="mt-10 flex flex-col gap-3 border-t border-white/10 pt-6 sm:mt-12 sm:flex-row sm:flex-wrap sm:gap-x-8 sm:gap-y-4 sm:pt-7">
            <div className="flex items-center gap-2 text-sm text-slate-300">
              <CheckCircle2
                size={17}
                className="text-primary-300"
              />
              Online Applications
            </div>

            <div className="flex items-center gap-2 text-sm text-slate-300">
              <CalendarCheck
                size={17}
                className="text-primary-300"
              />
              Recruitment Updates
            </div>

            <div className="flex items-center gap-2 text-sm text-slate-300">
              <UsersRound
                size={17}
                className="text-primary-300"
              />
              Career Opportunities
            </div>
          </div>
        </div>
      </section>

      {/* RECRUITMENT PROCESS */}
      <section className="space-y-7">
        <div className="text-center">
          <p className="text-xs font-bold uppercase tracking-widest text-primary-700">
            Your Career Journey
          </p>

          <h2 className="mt-3 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Your next step starts here
          </h2>

          <p className="mx-auto mt-4 max-w-2xl text-sm leading-7 text-slate-500">
            From discovering opportunities to following your
            recruitment progress, our career portal helps
            you stay connected at every stage.
          </p>
        </div>

        <div className="grid gap-5 md:grid-cols-3">
          {features.map((feature) => {
            const Icon = feature.icon;

            return (
              <article
                key={feature.title}
                className="group rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7 transition hover:border-primary-200 hover:shadow-md"
              >
                <div className="flex items-start justify-between">
                  <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary-50 text-primary-700 transition group-hover:bg-primary-100">
                    <Icon size={26} />
                  </div>

                  <span className="text-3xl font-extrabold text-slate-100">
                    {feature.number}
                  </span>
                </div>

                <h3 className="mt-6 text-xl font-bold text-slate-900">
                  {feature.title}
                </h3>

                <p className="mt-3 text-sm leading-7 text-slate-600">
                  {feature.description}
                </p>
              </article>
            );
          })}
        </div>
      </section>

      {/* TALENT POOL CTA */}
      <section className="grid items-center gap-8 rounded-3xl border border-slate-200 bg-white px-5 py-8 shadow-sm sm:px-7 sm:py-10 md:grid-cols-[1fr_auto] md:px-10">
        <div>
          <div className="mb-4 inline-flex items-center gap-2 rounded-full bg-primary-50 px-3 py-1.5 text-xs font-bold text-primary-700">
            <FileText size={14} />
            Future Opportunities
          </div>

          <h2 className="text-2xl font-bold text-slate-900 md:text-3xl">
            Don't see the right position yet?
          </h2>

          <p className="mt-4 max-w-xl text-sm leading-7 text-slate-600">
            Join our talent pool by submitting your CV.
            Our recruitment team can consider your profile
            for suitable openings in the future.
          </p>
        </div>

        <Link
          href="/talent-pool"
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary-700 px-6 py-3.5 text-sm font-bold text-white transition hover:bg-primary-800"
        >
          Submit Your CV
          <ArrowRight size={18} />
        </Link>
      </section>

      {/* TEAM CTA */}
      <section className="rounded-3xl bg-slate-950 px-5 py-8 text-center text-white sm:px-7 sm:py-10 md:px-12 md:py-14">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-white/10 text-primary-300">
          <UsersRound size={27} />
        </div>

        <h2 className="mt-5 text-2xl font-bold md:text-3xl">
          Get to know the people behind TTouch
        </h2>

        <p className="mx-auto mt-4 max-w-xl text-sm leading-7 text-slate-300">
          Learn more about our team, our people, and the
          professionals who help shape our organization.
        </p>

        <Link
          href="/team"
          className="mt-7 inline-flex items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-6 py-3 text-sm font-bold text-white transition hover:bg-white/20"
        >
          Meet Our Team
          <ArrowRight size={17} />
        </Link>
      </section>
    </div>
  );
}
