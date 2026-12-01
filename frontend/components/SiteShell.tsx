"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import Header from "@/components/Header";
import CandidateFrame from "@/components/candidate/CandidateFrame";
import { SessionProvider, useSession } from "@/lib/session";

const CANDIDATE_ROUTES = ["/dashboard", "/profile", "/settings"];

// Public pages that switch to the candidate workspace for signed-in candidates.
const SHARED_ROUTES = ["/jobs", "/talent-pool", "/contact"];

const matches = (pathname: string, base: string) =>
  pathname === base || pathname.startsWith(`${base}/`);

function Shell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { user, loading } = useSession();

  // AdminFrame handles its own sidebar, header, and layout.
  if (matches(pathname, "/admin")) {
    return <>{children}</>;
  }

  // The exam runs on its own screen without the site header and footer.
  if (matches(pathname, "/exam")) {
    return <>{children}</>;
  }

  // Wait for the session on shared pages so they mount once, in the right layout.
  const shared = SHARED_ROUTES.some((base) => matches(pathname, base));

  if (shared && loading) {
    return null;
  }

  // Candidate workspace: always for account pages, and for job pages when a
  // candidate is signed in so "Available Jobs" stays inside the sidebar layout.
  if (
    CANDIDATE_ROUTES.some((base) => matches(pathname, base)) ||
    (shared && user?.role === "CANDIDATE")
  ) {
    return <CandidateFrame>{children}</CandidateFrame>;
  }

  // Public website layout
  return (
    <>
      <Header />

      <main className="mx-auto min-h-[calc(100vh-140px)] max-w-6xl px-4 py-6 sm:py-8">
        {children}
      </main>

      <footer className="border-t border-slate-200 bg-white px-4 py-6 text-sm text-slate-500">
        <div className="mx-auto grid max-w-6xl items-center gap-3 text-center sm:grid-cols-3">
          <span className="hidden sm:block" />
          <span>© TTouch Career Portal</span>
          <Link href="/contact" className="font-semibold text-primary-700 hover:underline sm:justify-self-end">
            Contact Us
          </Link>
        </div>
      </footer>
    </>
  );
}

export default function SiteShell({ children }: { children: ReactNode }) {
  return (
    <SessionProvider>
      <Shell>{children}</Shell>
    </SessionProvider>
  );
}
