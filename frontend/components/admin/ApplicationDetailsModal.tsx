"use client";

import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  BriefcaseBusiness,
  CalendarDays,
  Clock3,
  GraduationCap,
  Mail,
  Phone,
  UserRound,
  X,
} from "lucide-react";
import { Status, type Item } from "@/components/admin/ui";
import ImageLightbox from "@/components/admin/ImageLightbox";
import { mediaUrl } from "@/lib/api";

function Row({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    <div className="flex items-start gap-3">
      <span className="mt-0.5 shrink-0 text-slate-400">{icon}</span>
      <div className="min-w-0">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
        <div className="mt-0.5 break-words text-sm text-slate-800">{children}</div>
      </div>
    </div>
  );
}

/** What the candidate submitted with this application (the CV has its own column). */
export default function ApplicationDetailsModal({
  app,
  departmentName,
  onClose,
  heading = "Application details",
  positionLabel = "Position",
  dateLabel = "Applied on",
  showShift = true,
}: {
  app: Item;
  departmentName: string;
  onClose: () => void;
  heading?: string;
  positionLabel?: string;
  dateLabel?: string;
  showShift?: boolean;
}) {
  const [zoom, setZoom] = useState(false);
  const user = app.user || {};
  const name = user.name || "Candidate";
  const skills: string[] = Array.isArray(app.skills) ? app.skills : [];
  const applied = app.createdAt ? new Date(String(app.createdAt)) : null;

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && !zoom && onClose();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = overflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose, zoom]);

  return createPortal(
    <div className="fixed inset-0 z-[9999] flex items-center justify-center sm:p-6" role="presentation">
      <button
        type="button"
        aria-label="Close application details"
        className="absolute inset-0 bg-slate-950/70"
        onClick={onClose}
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Application from ${name}`}
        className="relative z-10 flex h-full w-full max-w-2xl flex-col overflow-hidden bg-white shadow-2xl sm:h-auto sm:max-h-[90vh] sm:rounded-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3">
          <p className="text-sm font-bold text-slate-900">{heading}</p>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
          >
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          <div className="flex flex-col items-center gap-4 text-center sm:flex-row sm:text-left">
            {user.imageUrl ? (
              <button
                type="button"
                onClick={() => setZoom(true)}
                title="View photo"
                className="h-24 w-24 shrink-0 overflow-hidden rounded-2xl ring-4 ring-primary-50 transition hover:ring-primary-200"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={mediaUrl(user.imageUrl)} alt={name} className="h-full w-full object-cover" />
              </button>
            ) : (
              <span className="flex h-24 w-24 shrink-0 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
                <UserRound size={40} />
              </span>
            )}
            <div className="min-w-0">
              <h2 className="text-xl font-bold text-slate-900">{name}</h2>
              {user.headline && <p className="mt-0.5 text-sm text-slate-500">{user.headline}</p>}
              {app.status && (
                <div className="mt-2 flex justify-center sm:justify-start">
                  <Status value={String(app.status)} />
                </div>
              )}
            </div>
          </div>

          <div className="mt-6 grid gap-4 rounded-xl border border-slate-200 p-4 sm:grid-cols-2">
            <Row icon={<Mail size={16} />} label="Email">
              {user.email ? (
                <a href={`mailto:${user.email}`} className="text-primary-700 hover:underline">
                  {user.email}
                </a>
              ) : (
                "—"
              )}
            </Row>
            <Row icon={<Phone size={16} />} label="Phone">
              {user.phone ? (
                <a href={`tel:${user.phone}`} className="text-primary-700 hover:underline">
                  {user.phone}
                </a>
              ) : (
                "—"
              )}
            </Row>
            <Row icon={<BriefcaseBusiness size={16} />} label={positionLabel}>
              {app.job?.title || "—"}
              {departmentName && <span className="block text-xs text-slate-500">{departmentName}</span>}
            </Row>
            <Row icon={<CalendarDays size={16} />} label={dateLabel}>
              {applied && !Number.isNaN(applied.getTime())
                ? applied.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })
                : "—"}
            </Row>
            <Row icon={<GraduationCap size={16} />} label="Last educational degree">
              {app.lastDegree || "—"}
              {app.passingYear && (
                <span className="block text-xs text-slate-500">Passed {app.passingYear}</span>
              )}
            </Row>
            {showShift && (
              <Row icon={<Clock3 size={16} />} label="Preferred shift">
                {app.shift || "Not applicable"}
              </Row>
            )}
          </div>

          <section className="mt-6">
            <h3 className="text-sm font-bold text-slate-900">Skills</h3>
            {skills.length ? (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {skills.map((skill) => (
                  <span
                    key={skill}
                    className="rounded-lg bg-primary-50 px-2.5 py-1 text-xs font-semibold text-primary-700"
                  >
                    {skill}
                  </span>
                ))}
              </div>
            ) : (
              <p className="mt-1 text-sm text-slate-400">No skills provided</p>
            )}
          </section>

          <section className="mt-6">
            <h3 className="text-sm font-bold text-slate-900">Cover letter</h3>
            {app.coverLetter?.trim() ? (
              <p className="mt-2 whitespace-pre-wrap break-words rounded-xl bg-slate-50 p-4 text-sm leading-7 text-slate-700">
                {app.coverLetter}
              </p>
            ) : (
              <p className="mt-1 text-sm text-slate-400">No cover letter submitted</p>
            )}
          </section>
        </div>
      </div>

      {zoom && user.imageUrl && (
        <ImageLightbox src={mediaUrl(user.imageUrl)} alt={name} onClose={() => setZoom(false)} />
      )}
    </div>,
    document.body,
  );
}
