"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Bell,
  BookOpenCheck,
  BriefcaseBusiness,
  CalendarDays,
  CheckCheck,
  ClipboardList,
  FileQuestion,
  Loader2,
  Sparkles,
  Trophy,
  UserRoundSearch,
  type LucideIcon,
} from "lucide-react";
import { post, request } from "@/lib/api";
import { timeAgo, type AppNotification, type NotificationSummary } from "@/lib/notifications";

const ICONS: Record<string, { icon: LucideIcon; tone: string }> = {
  NEW_APPLICATION: { icon: ClipboardList, tone: "bg-indigo-50 text-indigo-600" },
  TALENT_POOL: { icon: UserRoundSearch, tone: "bg-emerald-50 text-emerald-600" },
  TALENT_POOL_STATUS: { icon: UserRoundSearch, tone: "bg-emerald-50 text-emerald-600" },
  EXAM_SUBMITTED: { icon: BookOpenCheck, tone: "bg-amber-50 text-amber-600" },
  APPLICATION_STATUS: { icon: BriefcaseBusiness, tone: "bg-indigo-50 text-indigo-600" },
  EXAM_INVITATION: { icon: FileQuestion, tone: "bg-violet-50 text-violet-600" },
  INTERVIEW: { icon: CalendarDays, tone: "bg-amber-50 text-amber-600" },
  EXAM_RESULT: { icon: Trophy, tone: "bg-emerald-50 text-emerald-600" },
  JOB_POSTED: { icon: Sparkles, tone: "bg-sky-50 text-sky-600" },
};

const PAGE_SIZE = 15;

/** Bell with an unread badge and a dropdown of the user's notifications. */
export default function NotificationBell({
  unread,
  onSummary,
}: {
  unread: number;
  onSummary: (summary: NotificationSummary) => void;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<AppNotification[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const wrapper = useRef<HTMLDivElement>(null);

  async function load(page: number) {
    setLoading(true);
    try {
      const result = await request<{ items: AppNotification[]; total: number } & NotificationSummary>(
        `/notifications?page=${page}&pageSize=${PAGE_SIZE}`,
      );
      setItems((prev) => (page === 1 ? result.items : [...prev, ...result.items]));
      setTotal(result.total);
      onSummary({ unread: result.unread, sections: result.sections });
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load notifications");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (open) void load(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Close on outside click or Escape.
  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (wrapper.current && !wrapper.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onClick);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClick);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  async function markRead(body: { ids?: string[]; all?: boolean }) {
    try {
      onSummary(await post<NotificationSummary>("/notifications/read", body));
      const now = new Date().toISOString();
      setItems((prev) => prev.map((n) => (body.all || body.ids?.includes(n.id) ? { ...n, readAt: n.readAt ?? now } : n)));
    } catch {
      // Not critical; the next refresh shows the real state.
    }
  }

  function openNotification(n: AppNotification) {
    if (!n.readAt) void markRead({ ids: [n.id] });
    if (!n.link) return;
    setOpen(false);
    if (/^https?:\/\//.test(n.link)) window.open(n.link, "_blank", "noopener,noreferrer");
    else router.push(n.link);
  }

  return (
    <div ref={wrapper} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
        aria-expanded={open}
        className="relative inline-flex h-10 w-10 items-center justify-center rounded-xl text-slate-600 transition hover:bg-slate-100 hover:text-primary-700"
      >
        <Bell size={20} />
        {unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold leading-none text-white ring-2 ring-white">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-12 z-50 w-[min(92vw,380px)] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
            <p className="text-sm font-bold text-slate-900">
              Notifications {unread > 0 && <span className="ml-1 rounded-full bg-rose-50 px-2 py-0.5 text-xs text-rose-700">{unread} new</span>}
            </p>
            <button
              type="button"
              disabled={!unread}
              onClick={() => void markRead({ all: true })}
              className="inline-flex items-center gap-1 text-xs font-semibold text-primary-700 hover:underline disabled:text-slate-300 disabled:no-underline"
            >
              <CheckCheck size={14} /> Mark all as read
            </button>
          </div>

          <div className="max-h-[70vh] overflow-y-auto">
            {error && <p className="m-3 rounded-xl bg-rose-50 p-3 text-xs text-rose-700">{error}</p>}
            {!loading && !items.length && !error && (
              <div className="px-6 py-10 text-center text-sm text-slate-500">
                <Bell size={26} className="mx-auto mb-2 text-slate-300" />
                You&apos;re all caught up.
              </div>
            )}
            <ul className="divide-y divide-slate-100">
              {items.map((n) => {
                const { icon: Icon, tone } = ICONS[n.type] ?? ICONS.APPLICATION_STATUS;
                return (
                  <li key={n.id}>
                    <button
                      type="button"
                      onClick={() => openNotification(n)}
                      className={`flex w-full items-start gap-3 px-4 py-3 text-left transition hover:bg-slate-50 ${n.readAt ? "" : "bg-primary-50/40"}`}
                    >
                      <span className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${tone}`}>
                        <Icon size={17} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className={`block text-sm ${n.readAt ? "font-medium text-slate-700" : "font-bold text-slate-900"}`}>{n.title}</span>
                        {n.body && <span className="mt-0.5 block text-xs leading-5 text-slate-500">{n.body}</span>}
                        <span className="mt-1 block text-[11px] text-slate-400">{timeAgo(n.createdAt)}</span>
                      </span>
                      {!n.readAt && <span aria-label="Unread" className="mt-2 h-2 w-2 shrink-0 rounded-full bg-primary-600" />}
                    </button>
                  </li>
                );
              })}
            </ul>
            {loading && (
              <p className="flex items-center justify-center gap-2 py-4 text-xs text-slate-500">
                <Loader2 size={14} className="animate-spin" /> Loading…
              </p>
            )}
            {!loading && items.length < total && (
              <button
                type="button"
                onClick={() => void load(Math.floor(items.length / PAGE_SIZE) + 1)}
                className="w-full border-t border-slate-100 py-3 text-xs font-semibold text-primary-700 hover:bg-slate-50"
              >
                Show older notifications
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
