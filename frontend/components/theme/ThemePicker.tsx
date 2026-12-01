"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Coffee, Leaf, Moon, Sun, SunMoon, Waves, type LucideIcon } from "lucide-react";
import { DAY_STARTS_AT, NIGHT_STARTS_AT, useTheme, type ResolvedTheme, type ThemePreference } from "@/lib/theme";

type Preview = { page: string; card: string; text: string; muted: string; accent: string; border: string };

// Preview colours mirror theme/tokens.ts (page = slate-50, card = white).
const PREVIEWS: Record<ResolvedTheme, Preview> = {
  light: { page: "#f8fafc", card: "#ffffff", text: "#0f172a", muted: "#cbd5e1", accent: "#4f46e5", border: "#e2e8f0" },
  dark: { page: "#0a1024", card: "#111b34", text: "#f1f5f9", muted: "#38466a", accent: "#3b82f6", border: "#283554" },
  soft: { page: "#f5f0e7", card: "#fffcf6", text: "#221e19", muted: "#e1d7c7", accent: "#ad7438", border: "#e1d7c7" },
  nature: { page: "#f3f8f5", card: "#ffffff", text: "#131d18", muted: "#d5e2db", accent: "#10b981", border: "#d5e2db" },
  ocean: { page: "#04161c", card: "#0a222b", text: "#e3f3f4", muted: "#28505c", accent: "#14b8a6", border: "#1b3f4a" },
};

export const THEME_OPTIONS: { value: ThemePreference; label: string; tagline: string; icon: LucideIcon }[] = [
  { value: "light", label: "Light", tagline: "Royal Indigo", icon: Sun },
  { value: "dark", label: "Dark", tagline: "Midnight Blue", icon: Moon },
  { value: "soft", label: "Soft", tagline: "Sand & Bronze", icon: Coffee },
  { value: "nature", label: "Nature", tagline: "Emerald White", icon: Leaf },
  { value: "ocean", label: "Ocean", tagline: "Ocean Teal", icon: Waves },
  { value: "system", label: "System", tagline: "Automatic Light/Dark", icon: SunMoon },
];

const hour = (h: number) => `${h % 12 || 12} ${h < 12 ? "AM" : "PM"}`;
const SYSTEM_HINT = `Light ${hour(DAY_STARTS_AT)} – ${hour(NIGHT_STARTS_AT)}, Dark at night (Bangladesh time)`;

/** Miniature of a page in the theme (System shows light and dark halves). */
function ThemeSwatch({ value, className = "" }: { value: ThemePreference; className?: string }) {
  const mock = (p: Preview) => (
    <div className="flex h-full w-full flex-col gap-[3px] p-[5px]" style={{ background: p.page }}>
      <div className="flex flex-1 flex-col gap-[3px] rounded-[3px] p-[4px]" style={{ background: p.card, border: `1px solid ${p.border}` }}>
        <div className="h-[3px] w-3/4 rounded-full" style={{ background: p.text }} />
        <div className="h-[3px] w-1/2 rounded-full" style={{ background: p.muted }} />
        <div className="mt-auto h-[5px] w-2/5 rounded-full" style={{ background: p.accent }} />
      </div>
    </div>
  );
  return (
    <span aria-hidden className={`flex overflow-hidden rounded-md border border-slate-200 ${className}`}>
      {value === "system" ? (
        <>
          <span className="w-1/2 overflow-hidden">{mock(PREVIEWS.light)}</span>
          <span className="w-1/2 overflow-hidden">{mock(PREVIEWS.dark)}</span>
        </>
      ) : (
        mock(PREVIEWS[value])
      )}
    </span>
  );
}

/** Header button + menu for switching theme. */
export function ThemeMenu({ align = "right" }: { align?: "left" | "right" }) {
  const { preference, resolved, setTheme } = useTheme();
  const [open, setOpen] = useState(false);
  const wrapper = useRef<HTMLDivElement>(null);
  const current = THEME_OPTIONS.find((o) => o.value === preference) ?? THEME_OPTIONS[THEME_OPTIONS.length - 1];
  const ShownIcon = preference === "system" ? THEME_OPTIONS.find((o) => o.value === resolved)!.icon : current.icon;

  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => wrapper.current && !wrapper.current.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onClick);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClick);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={wrapper} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={`Theme: ${current.label}`}
        aria-haspopup="menu"
        aria-expanded={open}
        title={`Theme: ${current.label}`}
        className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-slate-600 transition hover:bg-slate-100 hover:text-primary-700"
      >
        <ShownIcon size={19} />
      </button>
      {open && (
        <div
          role="menu"
          aria-label="Choose theme"
          className={`absolute top-12 z-50 w-72 overflow-hidden rounded-2xl border border-slate-200 bg-white p-1.5 shadow-2xl ${align === "right" ? "right-0" : "left-0"}`}
        >
          <p className="px-2.5 pb-1.5 pt-1 text-[11px] font-bold uppercase tracking-wide text-slate-500">Theme</p>
          {THEME_OPTIONS.map(({ value, label, tagline, icon: Icon }) => {
            const active = preference === value;
            return (
              <button
                key={value}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                title={value === "system" ? SYSTEM_HINT : undefined}
                onClick={() => {
                  setTheme(value);
                  setOpen(false);
                }}
                className={`flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left text-sm transition ${active ? "bg-primary-50 text-primary-700" : "text-slate-700 hover:bg-slate-50"}`}
              >
                <ThemeSwatch value={value} className="h-8 w-11 shrink-0" />
                <Icon size={16} className="shrink-0" />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{label}</span>
                  <span className={`block truncate text-xs ${active ? "text-primary-600" : "text-slate-500"}`}>{tagline}</span>
                </span>
                {active && <Check size={16} className="shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** Large theme cards with previews, for account settings. */
export function ThemeCards() {
  const { preference, resolved, setTheme } = useTheme();
  return (
    <div role="radiogroup" aria-label="Theme" className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {THEME_OPTIONS.map(({ value, label, tagline, icon: Icon }) => {
        const active = preference === value;
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => setTheme(value)}
            className={`group rounded-2xl border p-2.5 text-left transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-600 ${active ? "border-primary-500 ring-2 ring-primary-200" : "border-slate-200 hover:border-primary-300"}`}
          >
            <ThemeSwatch value={value} className="h-20 w-full" />
            <span className="mt-2.5 flex items-center gap-2 px-0.5 text-sm font-semibold text-slate-900">
              <Icon size={16} className={active ? "text-primary-600" : "text-slate-500"} />
              {label}
              {active && <Check size={15} className="ml-auto text-primary-600" />}
            </span>
            <span className="mt-0.5 block px-0.5 text-xs leading-5 text-slate-500">
              {tagline}
              {value === "system" && active ? ` · now ${resolved === "dark" ? "Dark" : "Light"}` : ""}
              {value === "system" && <span className="block text-slate-400">{SYSTEM_HINT}</span>}
            </span>
          </button>
        );
      })}
    </div>
  );
}
