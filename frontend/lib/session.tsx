"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { usePathname } from "next/navigation";
import { request } from "@/lib/api";
import { clearPendingApplication } from "@/lib/pendingApplication";
import { isThemePreference, useTheme, type ThemePreference } from "@/lib/theme";

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  role: string;
  imageUrl?: string | null;
  theme?: ThemePreference | null;
};

type SessionState = {
  user: SessionUser | null;
  /** True until the first /auth/me check finishes. */
  loading: boolean;
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
};

const SessionContext = createContext<SessionState | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [loading, setLoading] = useState(true);
  const { syncAccount } = useTheme();

  // Signed-in users get their saved theme on every device.
  useEffect(() => {
    if (loading) return;
    syncAccount(Boolean(user), isThemePreference(user?.theme) ? user!.theme! : null);
  }, [user, loading, syncAccount]);

  const refresh = useCallback(async () => {
    try {
      const data = await request<{ user: SessionUser }>("/auth/me");
      setUser(data.user);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  // The shell persists across client-side navigation, so re-check the session
  // on route changes (e.g. after login, registration or logout).
  useEffect(() => {
    void refresh();
  }, [pathname, refresh]);

  const logout = useCallback(async () => {
    try {
      await request("/auth/logout", { method: "POST" });
    } finally {
      await clearPendingApplication();
      window.location.href = "/";
    }
  }, []);

  return (
    <SessionContext.Provider value={{ user, loading, refresh, logout }}>
      {children}
    </SessionContext.Provider>
  );
}

export function useSession() {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession must be used inside SessionProvider");
  return ctx;
}
