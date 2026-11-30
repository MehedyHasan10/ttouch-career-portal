"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { BadgeCheck, LogOut, Menu, X } from "lucide-react";
import { useSession } from "@/lib/session";
import { ThemeMenu } from "@/components/theme/ThemePicker";

const PUBLIC_LINKS = [
  { href: "/jobs", label: "Jobs" },
  { href: "/team", label: "Our Team" },
  { href: "/talent-pool", label: "Talent Pool" },
];

const STAFF_ROLES = ["ADMIN", "HR", "REVIEWER"];

// External employee verification portal.
const VERIFICATION_URL = "https://employee.ttouch.clothing/";

function VerificationLink({ className, labelClassName }: { className: string; labelClassName?: string }) {
  return (
    <a
      href={VERIFICATION_URL}
      target="_blank"
      rel="noopener noreferrer"
      title="Employee Verification"
      aria-label="Employee Verification"
      className={`whitespace-nowrap ${className}`}
    >
      <BadgeCheck size={17} className="shrink-0" />
      <span className={labelClassName}>Employee Verification</span>
    </a>
  );
}

const verificationButton =
  "items-center gap-2 rounded-xl border border-primary-200 bg-primary-50 py-2 text-sm font-semibold text-primary-700 hover:bg-primary-100";

// Public site header. Signed-in candidates use the sidebar in CandidateFrame.
export default function Header() {
  const { user, logout } = useSession();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  // Close the mobile menu on navigation and with Escape.
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const accountLinks = user
    ? STAFF_ROLES.includes(user.role)
      ? [
          { href: "/admin", label: "Admin" },
          { href: "/admin/reviews", label: "Exam Reviews" },
        ]
      : [{ href: "/dashboard", label: "Dashboard" }]
    : [];

  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);

  const linkClass = (href: string) =>
    isActive(href) ? "text-primary-700" : "text-slate-700 hover:text-primary-700";

  return (
    <header className="sticky top-0 z-40 border-b bg-white/95 backdrop-blur">
      {/* Wide screens: pinned to the far right, outside the centred nav. */}
      <VerificationLink
        className={`absolute right-6 top-1/2 hidden -translate-y-1/2 px-4 min-[1440px]:inline-flex ${verificationButton}`}
      />
      <nav className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4">
        <Link href="/" className="shrink-0 text-xl font-extrabold text-primary-700">
          TTouch <span className="font-normal text-slate-600">Careers</span>
        </Link>

        {/* Desktop */}
        <div className="hidden items-center gap-6 text-sm font-semibold md:flex">
          {[...PUBLIC_LINKS, ...accountLinks].map(({ href, label }) => (
            <Link key={href} href={href} className={linkClass(href)}>
              {label}
            </Link>
          ))}
          {user ? (
            <button type="button" onClick={() => void logout()} className="text-slate-700 hover:text-rose-600">
              Logout
            </button>
          ) : (
            <>
              <Link href="/login" className={linkClass("/login")}>
                Login
              </Link>
              <Link
                href="/register"
                className="rounded-xl bg-primary-700 px-4 py-2 text-white hover:bg-primary-800"
              >
                Create Account
              </Link>
            </>
          )}
          {/* Icon only on small desktops, where the full label would crowd the nav. */}
          <VerificationLink
            className={`inline-flex ${verificationButton} px-2.5 lg:px-4 min-[1440px]:hidden`}
            labelClassName="hidden lg:inline"
          />
          <ThemeMenu />
        </div>

        {/* Mobile: theme + menu toggle */}
        <div className="flex items-center gap-1 md:hidden">
        <ThemeMenu />
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          aria-label={open ? "Close menu" : "Open menu"}
          aria-expanded={open}
          aria-controls="mobile-menu"
          className="rounded-lg p-2 text-slate-700 hover:bg-slate-100 md:hidden"
        >
          {open ? <X size={22} /> : <Menu size={22} />}
        </button>
        </div>
      </nav>

      {/* Mobile menu */}
      {open && (
        <>
          <div
            className="fixed inset-0 top-16 z-30 bg-slate-950/30 md:hidden"
            onClick={() => setOpen(false)}
            aria-hidden="true"
          />
          <div
            id="mobile-menu"
            className="absolute inset-x-0 top-16 z-40 border-b border-slate-200 bg-white px-4 pb-5 pt-2 shadow-lg md:hidden"
          >
            <ul className="space-y-1">
              {[...PUBLIC_LINKS, ...accountLinks].map(({ href, label }) => (
                <li key={href}>
                  <Link
                    href={href}
                    aria-current={isActive(href) ? "page" : undefined}
                    className={`block rounded-xl px-3 py-3 text-base font-semibold ${
                      isActive(href) ? "bg-primary-50 text-primary-700" : "text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    {label}
                  </Link>
                </li>
              ))}
            </ul>

            <div className="mt-3 border-t border-slate-100 pt-4">
              <VerificationLink
                className="mb-3 flex w-full items-center justify-center gap-2 rounded-xl border border-primary-200 bg-primary-50 px-4 py-3 text-sm font-semibold text-primary-700 hover:bg-primary-100"
              />
              {user ? (
                <button
                  type="button"
                  onClick={() => void logout()}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-rose-200 px-4 py-3 text-sm font-semibold text-rose-600 hover:bg-rose-50"
                >
                  <LogOut size={17} /> Logout
                </button>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  <Link
                    href="/login"
                    className="rounded-xl border border-slate-200 px-4 py-3 text-center text-sm font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Login
                  </Link>
                  <Link
                    href="/register"
                    className="rounded-xl bg-primary-700 px-4 py-3 text-center text-sm font-semibold text-white hover:bg-primary-800"
                  >
                    Create Account
                  </Link>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </header>
  );
}
