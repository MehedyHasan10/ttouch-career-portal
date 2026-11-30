"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { request } from "@/lib/api";

export type NotificationSection = "applications" | "talent-pool" | "grading";

export type NotificationSummary = {
  unread: number;
  sections: Record<NotificationSection, number>;
};

export type AppNotification = {
  id: string;
  type: string;
  title: string;
  body: string | null;
  link: string | null;
  readAt: string | null;
  createdAt: string;
};

const POLL_MS = 30_000;

/**
 * Unread notification counts for the signed-in user, refreshed every 30
 * seconds, on navigation and when the tab regains focus.
 */
export function useNotificationSummary(enabled: boolean) {
  const pathname = usePathname();
  const [summary, setSummary] = useState<NotificationSummary | null>(null);
  const active = useRef(enabled);
  active.current = enabled;

  const refresh = useCallback(async () => {
    if (!active.current) return;
    try {
      setSummary(await request<NotificationSummary>("/notifications/summary"));
    } catch {
      // Keep the last counts; the next poll tries again.
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    void refresh();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, POLL_MS);
    const onFocus = () => void refresh();
    window.addEventListener("focus", onFocus);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, [enabled, pathname, refresh]);

  return { summary, setSummary, refresh };
}

/** "5 min ago", "Yesterday", or a date. */
export function timeAgo(value: string) {
  const minutes = Math.floor((Date.now() - new Date(value).getTime()) / 60_000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days} days ago`;
  return new Date(value).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}
