"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BriefcaseBusiness,
  ClipboardList,
  BookOpenCheck,
  Headset,
  FileText,
  LayoutDashboard,
  Loader2,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Sparkles,
  UserRound,
  X,
} from "lucide-react";
import { useSession } from "@/lib/session";
import { mediaUrl } from "@/lib/api";
import { useNotificationSummary } from "@/lib/notifications";
import NotificationBell from "@/components/NotificationBell";
import { ThemeMenu } from "@/components/theme/ThemePicker";

const NAV = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, exact: true },
  { href: "/jobs", label: "Available Jobs", icon: BriefcaseBusiness },
  { href: "/dashboard/applications", label: "My Applications", icon: ClipboardList },
  { href: "/dashboard/exams", label: "My Exams", icon: BookOpenCheck },
  { href: "/dashboard/cvs", label: "My CVs", icon: FileText },
  { href: "/talent-pool", label: "Talent Pool", icon: Sparkles },
  { href: "/profile", label: "My Profile", icon: UserRound },
  { href: "/settings", label: "Settings", icon: Settings },
  { href: "/contact", label: "Contact Us", icon: Headset },
];

const COLLAPSE_KEY = "ttouch:sidebar-collapsed";

function isActive(pathname: string, href: string, exact?: boolean) {
  return exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
}

export default function CandidateFrame({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, loading, logout } = useSession();
  const { summary, setSummary } = useNotificationSummary(Boolean(user));
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem(COLLAPSE_KEY) === "1");
    } catch {
      // storage unavailable: keep default
    }
  }, []);

  function toggleCollapsed() {
    setCollapsed((prev) => {
      try {
        localStorage.setItem(COLLAPSE_KEY, prev ? "0" : "1");
      } catch {
        // ignore
      }
      return !prev;
    });
  }

  // Close the mobile drawer whenever the route changes.
  useEffect(() => setMobileOpen(false), [pathname]);

  useEffect(() => {
    if (loading) return;
    if (!user) router.replace(`/login?next=${encodeURIComponent(pathname)}`);
    else if (user.role !== "CANDIDATE") router.replace("/admin");
  }, [loading, user, pathname, router]);

  async function handleLogout() {
    setLoggingOut(true);
    await logout();
  }

  const ready = !loading && user?.role === "CANDIDATE";

  const sidebar = (mobile: boolean) => {
    const compact = collapsed && !mobile;
    return (
      <nav className="flex h-full flex-col gap-1 p-3" aria-label="Candidate menu">
        {NAV.map(({ href, label, icon: Icon, exact }) => {
          const active = isActive(pathname, href, exact);
          return (
            <Link
              key={href}
              href={href}
              title={compact ? label : undefined}
              aria-current={active ? "page" : undefined}
              className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition ${
                compact ? "justify-center" : ""
              } ${
                active
                  ? "bg-primary-700 text-white shadow-sm"
                  : "text-slate-600 hover:bg-primary-50 hover:text-primary-700"
              }`}
            >
              <Icon size={19} className="shrink-0" />
              {!compact && <span className="truncate">{label}</span>}
            </Link>
          );
        })}

        <button
          type="button"
          onClick={handleLogout}
          disabled={loggingOut}
          title={compact ? "Logout" : undefined}
          className={`mt-auto flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-rose-600 transition hover:bg-rose-50 disabled:opacity-60 ${
            compact ? "justify-center" : ""
          }`}
        >
          {loggingOut ? (
            <Loader2 size={19} className="shrink-0 animate-spin" />
          ) : (
            <LogOut size={19} className="shrink-0" />
          )}
          {!compact && "Logout"}
        </button>
      </nav>
    );
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-slate-200 bg-white px-4">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Open menu"
            className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
          >
            <Menu size={20} />
          </button>
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="hidden rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:inline-flex"
          >
            {collapsed ? <PanelLeftOpen size={20} /> : <PanelLeftClose size={20} />}
          </button>
          <Link href="/dashboard" className="text-lg font-extrabold text-primary-700">
            TTouch <span className="font-normal text-slate-600">Careers</span>
          </Link>
        </div>

        {user && (
          <div className="flex items-center gap-1">
          <ThemeMenu />
          <NotificationBell unread={summary?.unread ?? 0} onSummary={setSummary} />
          <Link
            href="/profile"
            className="flex min-w-0 items-center gap-2 rounded-xl px-2 py-1.5 hover:bg-slate-50"
          >
            <span className="hidden max-w-[12rem] truncate text-sm font-semibold text-slate-700 sm:block">
              {user.name}
            </span>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-slate-100 text-slate-400">
              {user.imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={mediaUrl(user.imageUrl)} alt="" className="h-full w-full object-cover" />
              ) : (
                <UserRound size={18} />
              )}
            </span>
          </Link>
          </div>
        )}
      </header>

      <div className="flex">
        <aside
          className={`sticky top-16 hidden h-[calc(100vh-4rem)] shrink-0 border-r border-slate-200 bg-white transition-[width] duration-200 lg:block ${
            collapsed ? "w-[76px]" : "w-64"
          }`}
        >
          {sidebar(false)}
        </aside>

        {mobileOpen && (
          <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true">
            <div className="absolute inset-0 bg-slate-950/50" onClick={() => setMobileOpen(false)} />
            <aside className="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col bg-white shadow-xl">
              <div className="flex h-16 items-center justify-between border-b border-slate-200 px-4">
                <span className="text-lg font-extrabold text-primary-700">
                  TTouch <span className="font-normal text-slate-600">Careers</span>
                </span>
                <button
                  type="button"
                  onClick={() => setMobileOpen(false)}
                  aria-label="Close menu"
                  className="rounded-lg p-2 text-slate-600 hover:bg-slate-100"
                >
                  <X size={20} />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto">{sidebar(true)}</div>
            </aside>
          </div>
        )}

        <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {ready ? (
            children
          ) : (
            <div className="flex items-center justify-center gap-2 py-24 text-sm text-slate-500">
              <Loader2 size={18} className="animate-spin" />
              Loading your workspace...
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
