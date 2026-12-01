"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import toast from "react-hot-toast";
import {
  LayoutDashboard, ClipboardList, BriefcaseBusiness, Building2,
  UsersRound, UserRoundSearch, BookOpenCheck, ListChecks,
  CalendarDays, ShieldCheck, LogOut, Menu, X,
  ChevronRight, RefreshCw, UserCog, CircleUserRound, Mail, ScrollText, ShieldAlert, Sparkles, Map as MapIcon,
} from "lucide-react";
import { post, request } from "@/lib/api";
import { useSession } from "@/lib/session";
import { useNotificationSummary, type NotificationSection, type NotificationSummary } from "@/lib/notifications";
import NotificationBell from "@/components/NotificationBell";
import { ThemeMenu } from "@/components/theme/ThemePicker";

// Pages whose sidebar item shows a count of new items; visiting the page
// marks them read.
const SECTION_PAGES: Record<string, NotificationSection> = {
  "/admin/applications": "applications",
  "/admin/talent-pool": "talent-pool",
  "/admin/grading": "grading",
  "/admin/reviews": "grading",
};

const sectionFor = (path: string) =>
  Object.entries(SECTION_PAGES).find(([href]) => path === href || path.startsWith(`${href}/`))?.[1];

const navigation = [
  { href: "/admin", label: "Overview", icon: LayoutDashboard },
  { href: "/admin/applications", label: "Applications", icon: ClipboardList },
  { href: "/admin/jobs", label: "Job Posts", icon: BriefcaseBusiness },
  { href: "/admin/departments", label: "Departments", icon: Building2 },
  { href: "/admin/team", label: "Our Team", icon: UsersRound },
  { href: "/admin/talent-pool", label: "Talent Pool", icon: UserRoundSearch },
  { href: "/admin/exams", label: "Online Exams", icon: BookOpenCheck },
  { href: "/admin/grading", label: "Grading", icon: ListChecks },
  { href: "/admin/interviews", label: "Interviews", icon: CalendarDays },
  { href: "/admin/reviews", label: "Exam Reviews", icon: ShieldCheck },
];

// Administrator-only configuration.
const settingsNavigation = [
  { href: "/admin/settings/email", label: "Email Settings", icon: Mail },
  { href: "/admin/settings/exam-security", label: "Exam Security", icon: ShieldAlert },
  { href: "/admin/settings/ai", label: "AI Configuration", icon: Sparkles },
  { href: "/admin/settings/audit", label: "Audit Log", icon: ScrollText },
];

const accountNavigation = [
  { href: "/admin/users", label: "Users", icon: UserCog, adminOnly: true },
  { href: "/admin/account", label: "My Account", icon: CircleUserRound, adminOnly: false },
  { href: "/admin/heatmap", label: "Application Heatmap", icon: MapIcon, adminOnly: false },
];

export default function AdminFrame({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const { user } = useSession();
  const { summary, setSummary } = useNotificationSummary(Boolean(user));

  async function markSectionRead(section: NotificationSection) {
    try {
      setSummary(await post<NotificationSummary>("/notifications/read", { section }));
    } catch {
      // The badge stays until the next successful refresh.
    }
  }

  // Opening Applications, Talent Pool or Grading marks their new items read.
  const currentSection = sectionFor(pathname);
  const currentCount = currentSection ? (summary?.sections[currentSection] ?? 0) : 0;
  useEffect(() => {
    if (user && currentSection && currentCount > 0) void markSectionRead(currentSection);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, currentSection, currentCount]);
  const accountLinks = accountNavigation.filter((item) => !item.adminOnly || user?.role === "ADMIN");
  const settingsLinks = user?.role === "ADMIN" ? settingsNavigation : [];
  const active = [...navigation, ...settingsLinks, ...accountLinks].find(({ href }) =>
    href === "/admin" ? pathname === href : pathname === href || pathname.startsWith(`${href}/`)
  );

  async function logout() {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await request("/auth/logout", { method: "POST" });
      setMobileOpen(false);
      router.replace("/login");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Logout failed. Please try again.");
      setLoggingOut(false);
    }
  }

  function renderLink({ href, label, icon: Icon }: { href: string; label: string; icon: typeof LayoutDashboard }) {
    const selected = href === "/admin" ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
    // Reviews shares the grading count but only Grading shows the badge.
    const section = href === "/admin/reviews" ? undefined : SECTION_PAGES[href];
    const count = section ? (summary?.sections[section] ?? 0) : 0;
    return (
      <Link key={href} href={href} onClick={() => setMobileOpen(false)} aria-current={selected ? "page" : undefined}
        className={`group flex min-h-11 items-center gap-3 rounded-xl px-3.5 py-2.5 text-[13px] font-semibold transition-colors ${selected ? "bg-primary-50 text-primary-700 ring-1 ring-primary-100" : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"}`}>
        <Icon size={18} strokeWidth={selected ? 2.3 : 1.9} className="shrink-0" />
        <span className="flex-1">{label}</span>
        {count > 0 && (
          <span aria-label={`${count} new`} className="flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-600 px-1.5 text-[10px] font-bold text-white">
            {count > 99 ? "99+" : count}
          </span>
        )}
        {selected && !count && <ChevronRight size={15} className="text-primary-500" />}
      </Link>
    );
  }

  const sidebar = (
    <div className="flex h-full min-h-0 flex-col bg-white">
      <div className="flex h-20 shrink-0 items-center justify-between border-b border-slate-100 px-5">
        <Link href="/admin" onClick={() => setMobileOpen(false)} className="flex min-w-0 items-center gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-primary-700 text-xl font-extrabold text-white shadow-lg shadow-primary-200">T</span>
          <span className="min-w-0">
            <span className="block truncate text-sm font-extrabold tracking-tight text-slate-900">TTouch Careers</span>
            <span className="block text-[11px] text-slate-500">Recruitment workspace</span>
          </span>
        </Link>
        <button type="button" onClick={() => setMobileOpen(false)} aria-label="Close navigation" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 lg:hidden"><X size={20} /></button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-5">
        <p className="mb-3 px-3 text-[10px] font-extrabold uppercase tracking-[0.2em] text-slate-400">Management</p>
        <nav aria-label="Admin navigation" className="space-y-1">
          {navigation.map(renderLink)}
        </nav>
        {settingsLinks.length > 0 && (
          <>
            <p className="mb-3 mt-6 px-3 text-[10px] font-extrabold uppercase tracking-[0.2em] text-slate-400">Settings</p>
            <nav aria-label="Settings navigation" className="space-y-1">
              {settingsLinks.map(renderLink)}
            </nav>
          </>
        )}
        <p className="mb-3 mt-6 px-3 text-[10px] font-extrabold uppercase tracking-[0.2em] text-slate-400">Account</p>
        <nav aria-label="Account navigation" className="space-y-1">
          {accountLinks.map(renderLink)}
        </nav>
      </div>

      <div className="shrink-0 border-t border-slate-100 p-3">
        <Link href="/admin/account" onClick={() => setMobileOpen(false)} className="mb-2 block rounded-xl bg-slate-50 p-3 hover:bg-slate-100">
          <p className="truncate text-xs font-bold text-slate-900">{user?.name || "Admin workspace"}</p>
          <p className="mt-0.5 truncate text-[11px] text-slate-500">{user?.email || "Recruitment management"}</p>
        </Link>
        <button type="button" onClick={() => void logout()} disabled={loggingOut}
          className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-rose-50 px-4 text-sm font-bold text-rose-700 transition hover:bg-rose-100 disabled:cursor-wait disabled:opacity-60">
          {loggingOut ? <RefreshCw size={17} className="animate-spin" /> : <LogOut size={17} />}
          {loggingOut ? "Signing out..." : "Logout"}
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 lg:flex">
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 border-r border-slate-200 lg:block">{sidebar}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button type="button" aria-label="Close navigation overlay" onClick={() => setMobileOpen(false)} className="absolute inset-0 bg-slate-950/60" />
          <aside className="relative h-full w-[min(85vw,288px)] shadow-2xl">{sidebar}</aside>
        </div>
      )}
      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-30 flex min-h-16 items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-4 backdrop-blur md:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button type="button" aria-label="Open navigation" onClick={() => setMobileOpen(true)} className="rounded-lg p-2 text-slate-700 hover:bg-slate-100 lg:hidden"><Menu size={21} /></button>
            <p className="truncate text-sm text-slate-500">Workspace <span className="mx-1 text-slate-300">/</span> <strong className="text-slate-900">{active?.label ?? "Admin"}</strong></p>
          </div>
          <div className="flex items-center gap-1">
            <ThemeMenu />
            {user && <NotificationBell unread={summary?.unread ?? 0} onSummary={setSummary} />}
          </div>
        </header>
        <main className="mx-auto w-full max-w-[1600px] space-y-6 p-4 md:p-8">{children}</main>
      </div>
    </div>
  );
}
