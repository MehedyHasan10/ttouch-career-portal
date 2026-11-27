"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { LogOut, Menu, X } from "lucide-react";
import { useSession } from "@/lib/session";

const PUBLIC_LINKS = [
  { href: "/jobs", label: "Jobs" },
  { href: "/team", label: "Our Team" },
  { href: "/talent-pool", label: "Talent Pool" },
];

const STAFF_ROLES = ["ADMIN", "HR", "REVIEWER"];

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
    isActive(href) ? "text-brand-700" : "text-slate-700 hover:text-brand-700";

  return (
    <header className="sticky top-0 z-40 border-b bg-white/95 backdrop-blur">
      <nav className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4">
        <Link href="/" className="shrink-0 text-xl font-extrabold text-brand-700">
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
                className="rounded-xl bg-indigo-700 px-4 py-2 text-white hover:bg-indigo-800"
              >
                Create Account
              </Link>
            </>
          )}
        </div>

        {/* Mobile toggle */}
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
                      isActive(href) ? "bg-indigo-50 text-brand-700" : "text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    {label}
                  </Link>
                </li>
              ))}
            </ul>

            <div className="mt-3 border-t border-slate-100 pt-4">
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
                    className="rounded-xl bg-indigo-700 px-4 py-3 text-center text-sm font-semibold text-white hover:bg-indigo-800"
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
