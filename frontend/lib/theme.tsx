"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { request } from "@/lib/api";

// Theme preference (what the user picked) and resolved theme (what is shown).
// The choice lives in localStorage, and in the account when signed in. The
// inline script in app/layout.tsx applies it before the first paint.

export type ThemePreference = "system" | "light" | "dark" | "soft" | "nature" | "ocean";
export type ResolvedTheme = Exclude<ThemePreference, "system">;

export const THEME_STORAGE_KEY = "ttouch-theme";
const PREFERENCES: ThemePreference[] = ["system", "light", "dark", "soft", "nature", "ocean"];
const DARK_THEMES: ResolvedTheme[] = ["dark", "ocean"];
// Themes that were renamed or retired, and what replaces them.
const RETIRED: Record<string, ThemePreference> = { midnight: "dark" };

export const isThemePreference = (value: unknown): value is ThemePreference =>
  typeof value === "string" && (PREFERENCES as string[]).includes(value);

/** A stored theme value as a current preference (retired themes mapped, unknown ones dropped). */
export const toThemePreference = (value: unknown): ThemePreference | null =>
  isThemePreference(value) ? value : typeof value === "string" && Object.prototype.hasOwnProperty.call(RETIRED, value) ? RETIRED[value] : null;

// System mode follows the time of day in Bangladesh (UTC+6, no daylight
// saving): Light from 6 AM to 6 PM, Dark at night.
const BANGLADESH_UTC_OFFSET = 6;
export const DAY_STARTS_AT = 6;
export const NIGHT_STARTS_AT = 18;

const systemTheme = (): ResolvedTheme => {
  const hour = (new Date().getUTCHours() + BANGLADESH_UTC_OFFSET) % 24;
  return hour >= DAY_STARTS_AT && hour < NIGHT_STARTS_AT ? "light" : "dark";
};

const resolve = (preference: ThemePreference): ResolvedTheme => (preference === "system" ? systemTheme() : preference);

/** Script run in <head> before the page paints, so there is no theme flash. */
export const themeInitScript = `(function(){try{var p=localStorage.getItem("${THEME_STORAGE_KEY}");var o=${JSON.stringify(RETIRED)};if(p&&o.hasOwnProperty(p))p=o[p];if(${JSON.stringify(PREFERENCES)}.indexOf(p)<0)p="system";var h=(new Date().getUTCHours()+${BANGLADESH_UTC_OFFSET})%24;var r=p==="system"?(h>=${DAY_STARTS_AT}&&h<${NIGHT_STARTS_AT}?"light":"dark"):p;var d=document.documentElement;d.setAttribute("data-theme",r);d.setAttribute("data-theme-preference",p);d.style.colorScheme=${JSON.stringify(DARK_THEMES)}.indexOf(r)<0?"light":"dark";}catch(e){}})();`;

function apply(resolved: ResolvedTheme, preference: ThemePreference, animate: boolean) {
  const root = document.documentElement;
  if (animate && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    root.classList.add("theme-transition");
    window.setTimeout(() => root.classList.remove("theme-transition"), 350);
  }
  root.setAttribute("data-theme", resolved);
  root.setAttribute("data-theme-preference", preference);
  root.style.colorScheme = DARK_THEMES.includes(resolved) ? "dark" : "light";
}

type ThemeState = {
  preference: ThemePreference;
  resolved: ResolvedTheme;
  /** Changes the theme instantly; saved locally and, when signed in, to the account. */
  setTheme: (preference: ThemePreference) => void;
  /** Called by the session: whether a user is signed in, and their saved theme. */
  syncAccount: (signedIn: boolean, saved: ThemePreference | null) => void;
};

const ThemeContext = createContext<ThemeState | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [preference, setPreference] = useState<ThemePreference>("system");
  const [resolved, setResolved] = useState<ResolvedTheme>("light");
  const signedIn = useRef(false);

  const activate = useCallback((next: ThemePreference, animate: boolean) => {
    const shown = resolve(next);
    setPreference(next);
    setResolved(shown);
    apply(shown, next, animate);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Storage unavailable: the theme still applies for this visit.
    }
  }, []);

  // Pick up what the head script applied.
  useEffect(() => {
    let stored: string | null = null;
    try {
      stored = localStorage.getItem(THEME_STORAGE_KEY);
    } catch {
      stored = null;
    }
    const initial = toThemePreference(stored) ?? "system";
    // Rewrite only a retired theme (e.g. midnight -> dark); an empty value stays
    // empty so the default is never saved as if the user had chosen it.
    if (stored !== null && initial !== stored) {
      try {
        localStorage.setItem(THEME_STORAGE_KEY, initial);
      } catch {
        // Storage unavailable.
      }
    }
    const shown = resolve(initial);
    setPreference(initial);
    setResolved(shown);
    // Re-apply in case the hour changed while the page was loading.
    apply(shown, initial, false);
  }, []);

  // System mode switches between Light and Dark as day turns to night. Checked
  // every minute, and when the tab comes back (timers pause while asleep).
  useEffect(() => {
    if (preference !== "system") return;
    // Only the shown theme changes; the stored preference stays as it was.
    const check = () => {
      const shown = systemTheme();
      if (document.documentElement.getAttribute("data-theme") === shown) return;
      setResolved(shown);
      apply(shown, "system", true);
    };
    const timer = window.setInterval(check, 60_000);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [preference]);

  // Keep other tabs in step.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      const next = e.key === THEME_STORAGE_KEY ? toThemePreference(e.newValue) : null;
      if (next) activate(next, true);
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [activate]);

  const setTheme = useCallback(
    (next: ThemePreference) => {
      activate(next, true);
      if (signedIn.current)
        void request("/auth/preferences", { method: "PATCH", body: JSON.stringify({ theme: next }) }).catch(() => {
          // Saved locally either way; the account copy updates next time.
        });
    },
    [activate],
  );

  const syncAccount = useCallback(
    (isSignedIn: boolean, saved: ThemePreference | null) => {
      const wasSignedIn = signedIn.current;
      signedIn.current = isSignedIn;
      if (!isSignedIn || wasSignedIn) return;
      let local: string | null = null;
      try {
        local = localStorage.getItem(THEME_STORAGE_KEY);
      } catch {
        local = null;
      }
      if (saved) {
        // The account's choice follows the user to this device.
        if (saved !== local) activate(saved, true);
      } else if (isThemePreference(local)) {
        // First sign-in since choosing a theme here: remember it on the account.
        void request("/auth/preferences", { method: "PATCH", body: JSON.stringify({ theme: local }) }).catch(() => {});
      }
    },
    [activate],
  );

  const value = useMemo(() => ({ preference, resolved, setTheme, syncAccount }), [preference, resolved, setTheme, syncAccount]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used inside ThemeProvider");
  return ctx;
}

export const isDarkTheme = (theme: ResolvedTheme) => DARK_THEMES.includes(theme);
