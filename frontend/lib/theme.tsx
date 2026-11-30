"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { request } from "@/lib/api";

// Theme preference (what the user picked) and resolved theme (what is shown).
// The choice lives in localStorage, and in the account when signed in. The
// inline script in app/layout.tsx applies it before the first paint.

export type ThemePreference = "system" | "light" | "dark" | "midnight" | "soft";
export type ResolvedTheme = Exclude<ThemePreference, "system">;

export const THEME_STORAGE_KEY = "ttouch-theme";
const PREFERENCES: ThemePreference[] = ["system", "light", "dark", "midnight", "soft"];
const DARK_THEMES: ResolvedTheme[] = ["dark", "midnight"];

export const isThemePreference = (value: unknown): value is ThemePreference =>
  typeof value === "string" && (PREFERENCES as string[]).includes(value);

const systemTheme = (): ResolvedTheme =>
  typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";

const resolve = (preference: ThemePreference): ResolvedTheme => (preference === "system" ? systemTheme() : preference);

/** Script run in <head> before the page paints, so there is no theme flash. */
export const themeInitScript = `(function(){try{var p=localStorage.getItem("${THEME_STORAGE_KEY}");if(["system","light","dark","midnight","soft"].indexOf(p)<0)p="system";var r=p==="system"?(window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"):p;var d=document.documentElement;d.setAttribute("data-theme",r);d.setAttribute("data-theme-preference",p);d.style.colorScheme=(r==="dark"||r==="midnight")?"dark":"light";}catch(e){}})();`;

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
    const initial = isThemePreference(stored) ? stored : "system";
    const shown = resolve(initial);
    setPreference(initial);
    setResolved(shown);
    // Re-apply in case the device setting changed while the page was loading.
    apply(shown, initial, false);
  }, []);

  // System mode follows the device setting live.
  useEffect(() => {
    if (preference !== "system") return;
    const query = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => activate("system", true);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, [preference, activate]);

  // Keep other tabs in step.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === THEME_STORAGE_KEY && isThemePreference(e.newValue)) activate(e.newValue, true);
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
