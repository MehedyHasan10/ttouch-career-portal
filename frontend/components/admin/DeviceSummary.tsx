import { Monitor, Smartphone, Tablet } from "lucide-react";

export type DeviceSession = {
  id: string;
  browser?: string | null;
  os?: string | null;
  deviceType?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  createdAt: string;
  lastSeenAt: string;
  current?: boolean;
};

export function formatDateTime(value?: string | null) {
  if (!value) return "—";
  return new Date(value).toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function timeAgo(value?: string | null) {
  if (!value) return "Never";
  const minutes = Math.round((Date.now() - new Date(value).getTime()) / 60000);
  if (minutes < 5) return "Active now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return days < 30 ? `${days} d ago` : formatDateTime(value);
}

function DeviceIcon({ type }: { type?: string | null }) {
  const Icon = type === "Mobile" ? Smartphone : type === "Tablet" ? Tablet : Monitor;
  return <Icon size={18} className="shrink-0 text-primary-600" />;
}

/** One device a user is signed in on. */
export default function DeviceSummary({ session }: { session: DeviceSession }) {
  return (
    <div className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3">
      <DeviceIcon type={session.deviceType} />
      <div className="min-w-0 flex-1 text-xs">
        <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-800">
          {session.browser || "Unknown browser"} on {session.os || "Unknown OS"}
          {session.current && (
            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
              This device
            </span>
          )}
        </p>
        <dl className="mt-1.5 grid gap-x-4 gap-y-1 text-slate-500 sm:grid-cols-2">
          <div>
            <dt className="inline">Type: </dt>
            <dd className="inline text-slate-700">{session.deviceType || "Unknown"}</dd>
          </div>
          <div>
            <dt className="inline">IP: </dt>
            <dd className="inline text-slate-700">{session.ipAddress || "Unknown"}</dd>
          </div>
          <div>
            <dt className="inline">Signed in: </dt>
            <dd className="inline text-slate-700">{formatDateTime(session.createdAt)}</dd>
          </div>
          <div>
            <dt className="inline">Last active: </dt>
            <dd className="inline text-slate-700">{timeAgo(session.lastSeenAt)}</dd>
          </div>
        </dl>
        {session.userAgent && (
          <p className="mt-1.5 break-all text-[11px] text-slate-400" title="Browser user agent">
            {session.userAgent}
          </p>
        )}
      </div>
    </div>
  );
}
