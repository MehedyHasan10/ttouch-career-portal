"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Coffee, Monitor, Moon, MoonStar, Sun, type LucideIcon } from "lucide-react";
import { useTheme, type ResolvedTheme, type ThemePreference } from "@/lib/theme";

type Preview = { page: string; card: string; text: string; muted: string; accent: string; border: string };

// Preview colours mirror theme/tokens.ts (page = slate-50, card = white).
const PREVIEWS: Record<ResolvedTheme, Preview> = {
  light: { page: "#f8fafc", card: "#ffffff", text: "#0f172a", muted: "#cbd5e1", accent: "#4f46e5", border: "#e2e8f0" },
  dark: { page: "#0b1120", card: "#111a2e", text: "#f1f5f9", muted: "#3a4762", accent: "#6366f1", border: "#2a3650" },
  midnight: { page: "#000000", card: "#0a0a0a", text: "#f5f5f5", muted: "#333333", accent: "#6366f1", border: "#262626" },
  soft: { page: "#f6f2eb", card: "#fffcf7", text: "#221e19", muted: "#e2d9ca", accent: "#4f46e5", border: "#e2d9ca" },
};

export const THEME_OPTIONS: { value: ThemePreference; label: string; description: string; icon: LucideIcon }[] = [
  { value: "system", label: "System", description: "Matches your device's light or dark setting", icon: Monitor },
  { value: "light", label: "Light", description: "Bright and clean", icon: Sun },
  { value: "dark", label: "Dark", description: "Easy on the eyes in low light", icon: Moon },
  { value: "midnight", label: "Midnight", description: "True black, ideal for OLED screens", icon: MoonStar },
  { value: "soft", label: "Soft", description: "Warm neutral tones, low glare", icon: Coffee },
];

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
  const current = THEME_OPTIONS.find((o) => o.value === preference) ?? THEME_OPTIONS[0];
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
        className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-slate-600 transition hover:bg-slate-100 hover:text-indigo-700"
      >
        <ShownIcon size={19} />
      </button>
      {open && (
        <div
          role="menu"
          aria-label="Choose theme"
          className={`absolute top-12 z-50 w-64 overflow-hidden rounded-2xl border border-slate-200 bg-white p-1.5 shadow-2xl ${align === "right" ? "right-0" : "left-0"}`}
        >
          <p className="px-2.5 pb-1.5 pt-1 text-[11px] font-bold uppercase tracking-wide text-slate-500">Theme</p>
          {THEME_OPTIONS.map(({ value, label, icon: Icon }) => {
            const active = preference === value;
            return (
              <button
                key={value}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                onClick={() => {
                  setTheme(value);
                  setOpen(false);
                }}
                className={`flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left text-sm transition ${active ? "bg-indigo-50 text-indigo-700" : "text-slate-700 hover:bg-slate-50"}`}
              >
                <ThemeSwatch value={value} className="h-8 w-11 shrink-0" />
                <Icon size={16} className="shrink-0" />
                <span className="flex-1 font-semibold">{label}</span>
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
      {THEME_OPTIONS.map(({ value, label, description, icon: Icon }) => {
        const active = preference === value;
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => setTheme(value)}
            className={`group rounded-2xl border p-2.5 text-left transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600 ${active ? "border-indigo-500 ring-2 ring-indigo-200" : "border-slate-200 hover:border-indigo-300"}`}
          >
            <ThemeSwatch value={value} className="h-20 w-full" />
            <span className="mt-2.5 flex items-center gap-2 px-0.5 text-sm font-semibold text-slate-900">
              <Icon size={16} className={active ? "text-indigo-600" : "text-slate-500"} />
              {label}
              {active && <Check size={15} className="ml-auto text-indigo-600" />}
            </span>
            <span className="mt-0.5 block px-0.5 text-xs leading-5 text-slate-500">
              {description}
              {value === "system" && active ? ` (now ${resolved === "dark" ? "dark" : "light"})` : ""}
            </span>
          </button>
        );
      })}
    </div>
  );
}
