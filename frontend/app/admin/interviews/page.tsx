"use client";

import { useState, type FormEvent } from "react";
import toast from "react-hot-toast";
import {
  CalendarClock,
  ExternalLink,
  Loader2,
  Search,
  Send,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { mediaUrl, post } from "@/lib/api";
import { useAdminData } from "@/components/admin/useAdminData";
import AdminGate from "@/components/admin/AdminGate";
import { Status } from "@/components/admin/ui";
import Modal from "@/components/admin/Modal";
import Pagination from "@/components/admin/Pagination";
import { useDebouncedValue, usePagedList } from "@/components/admin/usePagedList";
import InterviewCandidatesModal, { type SelectedCandidate } from "@/components/admin/InterviewCandidatesModal";

type Interview = {
  id: string;
  scheduledAt: string;
  slotMinutes: number | null;
  meetingUrl: string | null;
  notes: string | null;
  createdAt: string;
  application: {
    id: string;
    status: string;
    user: { id: string; name: string; email: string; imageUrl: string | null };
    job: { title: string };
  };
  email: { id: string; status: string; lastError: string | null; sentAt: string | null } | null;
};

type BulkResult = {
  scheduled: { applicationId: string; scheduledAt: string }[];
  skipped: { applicationId: string; reason: string }[];
};

const field =
  "h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-800 outline-none focus:border-primary-400 focus:ring-4 focus:ring-primary-50";
const caption = "mb-1.5 block text-sm font-semibold text-slate-700";

const EMAIL_STYLES: Record<string, string> = {
  SENT: "bg-emerald-50 text-emerald-700",
  QUEUED: "bg-sky-50 text-sky-700",
  SENDING: "bg-amber-50 text-amber-700",
  FAILED: "bg-rose-50 text-rose-700",
  SKIPPED: "bg-slate-100 text-slate-600",
};
const EMAIL_LABELS: Record<string, string> = {
  SENT: "Email sent",
  QUEUED: "Email queued",
  SENDING: "Sending",
  FAILED: "Email failed",
  SKIPPED: "Email not sent",
};

const timeOnly = (date: Date) => date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
const dateTime = (date: Date) =>
  date.toLocaleString([], { weekday: "short", day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

// Local "YYYY-MM-DDTHH:mm" for the datetime-local min attribute.
const localNow = () => {
  const d = new Date(Date.now() - new Date().getTimezoneOffset() * 60_000);
  return d.toISOString().slice(0, 16);
};

export default function Page() {
  const { user, loading } = useAdminData([]);
  const [selected, setSelected] = useState<SelectedCandidate[]>([]);
  const [picking, setPicking] = useState(false);
  const [startsAt, setStartsAt] = useState("");
  const [slotMinutes, setSlotMinutes] = useState(30);
  const [meetingUrl, setMeetingUrl] = useState("");
  const [notes, setNotes] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<(BulkResult & { names: Record<string, string> }) | null>(null);

  const [when, setWhen] = useState<"UPCOMING" | "PAST">("UPCOMING");
  const [search, setSearch] = useState("");
  const debounced = useDebouncedValue(search, 300);
  const list = usePagedList<Interview, { counts: { UPCOMING: number; PAST: number } }>(
    "/admin/interviews",
    { when, search: debounced },
    { enabled: Boolean(user) },
  );

  const start = startsAt ? new Date(startsAt) : null;
  const slot = Number.isFinite(slotMinutes) && slotMinutes > 0 ? slotMinutes : 0;
  // The time each selected candidate will be told to join.
  const slotFor = (index: number) => (start ? new Date(start.getTime() + index * slot * 60_000) : null);
  const lastEnd = start && selected.length ? new Date(start.getTime() + selected.length * slot * 60_000) : null;

  function validate() {
    if (!selected.length) return "Select at least one candidate";
    if (!start || Number.isNaN(start.getTime())) return "Choose the interview date and start time";
    if (start.getTime() < Date.now() - 60_000) return "Choose a start time in the future";
    if (!Number.isInteger(slotMinutes) || slotMinutes < 0 || slotMinutes > 480) return "Minutes per candidate must be between 0 and 480";
    if (meetingUrl.trim()) {
      try {
        const url = new URL(meetingUrl.trim());
        if (!["http:", "https:"].includes(url.protocol)) throw new Error();
      } catch {
        return "Enter a valid meeting link starting with https://";
      }
    }
    if (notes.length > 2000) return "Notes must be at most 2000 characters";
    return null;
  }

  function review(event: FormEvent) {
    event.preventDefault();
    const problem = validate();
    if (problem) return toast.error(problem);
    setConfirming(true);
  }

  async function send() {
    setSending(true);
    try {
      const response = await post<BulkResult>("/admin/interviews/bulk", {
        applicationIds: selected.map((s) => s.id),
        startsAt: start!.toISOString(),
        slotMinutes: slot,
        meetingUrl: meetingUrl.trim(),
        notes: notes.trim() || undefined,
      });
      setResult({ ...response, names: Object.fromEntries(selected.map((s) => [s.id, s.name])) });
      setConfirming(false);
      setSelected([]);
      toast.success(
        `${response.scheduled.length} interview${response.scheduled.length === 1 ? "" : "s"} scheduled and invitation${response.scheduled.length === 1 ? "" : "s"} sent`,
      );
      setWhen("UPCOMING");
      await list.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to schedule interviews");
    } finally {
      setSending(false);
    }
  }

  const counts = list.response?.counts;

  return (
    <AdminGate loading={loading} user={user}>
      <div className="space-y-6">
        <div>
          <p className="mb-2 text-xs font-bold uppercase tracking-widest text-primary-700">Recruitment Management</p>
          <h1 className="text-3xl font-bold text-slate-900">Interviews</h1>
          <p className="mt-1 text-sm text-slate-500">
            Invite candidates who passed their exam. Each one receives the meeting link and the time they can join.
          </p>
        </div>

        <form onSubmit={review} noValidate className="rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-100 px-5 py-4 sm:px-6">
            <h2 className="text-lg font-bold text-slate-900">Schedule interviews</h2>
            <p className="text-sm text-slate-500">Choose candidates, set when they join, and send everyone their invitation.</p>
          </div>

          <div className="grid gap-6 p-5 sm:p-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
            {/* Candidates */}
            <section>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <Users size={17} className="text-primary-600" /> Candidates
                  <span className="rounded-full bg-primary-50 px-2 py-0.5 text-xs text-primary-700">{selected.length}</span>
                </h3>
                <div className="flex gap-2">
                  {selected.length > 0 && (
                    <button type="button" onClick={() => setSelected([])} className="rounded-lg px-3 py-2 text-xs font-semibold text-slate-500 hover:bg-slate-100">
                      Clear all
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setPicking(true)}
                    className="inline-flex items-center gap-2 rounded-xl border border-primary-200 bg-primary-50 px-4 py-2 text-sm font-semibold text-primary-700 hover:bg-primary-100"
                  >
                    <UserPlus size={16} /> Select candidates
                  </button>
                </div>
              </div>

              {selected.length ? (
                <ol className="max-h-[360px] space-y-2 overflow-y-auto pr-1">
                  {selected.map((s, i) => {
                    const at = slotFor(i);
                    return (
                      <li key={s.id} className="flex items-center gap-3 rounded-xl border border-slate-200 px-3 py-2.5">
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary-100 text-xs font-bold text-primary-700">{i + 1}</span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-slate-900">{s.name}</p>
                          <p className="truncate text-xs text-slate-500">{s.email} · {s.job}</p>
                        </div>
                        <span className="shrink-0 text-right text-xs font-semibold text-slate-700">
                          {at ? (
                            <>
                              {timeOnly(at)}
                              {slot > 0 && <span className="block font-normal text-slate-400">to {timeOnly(new Date(at.getTime() + slot * 60_000))}</span>}
                            </>
                          ) : (
                            <span className="font-normal text-slate-400">Set a time</span>
                          )}
                        </span>
                        <button
                          type="button"
                          onClick={() => setSelected(selected.filter((x) => x.id !== s.id))}
                          aria-label={`Remove ${s.name}`}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <X size={15} />
                        </button>
                      </li>
                    );
                  })}
                </ol>
              ) : (
                <button
                  type="button"
                  onClick={() => setPicking(true)}
                  className="flex w-full flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-slate-200 px-6 py-10 text-center text-sm text-slate-500 hover:border-primary-300 hover:text-primary-700"
                >
                  <UserPlus size={26} />
                  <span className="font-semibold">Select candidates who passed the exam</span>
                  <span className="text-xs">You can pick several candidates and send all invitations at once.</span>
                </button>
              )}
            </section>

            {/* Schedule */}
            <section className="space-y-4">
              <label className="block">
                <span className={caption}>Interview date and start time</span>
                <input type="datetime-local" className={field} min={localNow()} value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />
              </label>
              <label className="block">
                <span className={caption}>Minutes per candidate</span>
                <input
                  type="number"
                  min={0}
                  max={480}
                  step={5}
                  className={field}
                  value={Number.isFinite(slotMinutes) ? slotMinutes : ""}
                  onChange={(e) => setSlotMinutes(e.target.value === "" ? 0 : Number(e.target.value))}
                />
                <span className="mt-1 block text-xs text-slate-500">
                  Each candidate gets their own time slot in the order listed. Use 0 to invite everyone for the same time.
                </span>
              </label>
              <label className="block">
                <span className={caption}>Meeting link</span>
                <input type="url" className={field} value={meetingUrl} placeholder="https://meet.google.com/..." onChange={(e) => setMeetingUrl(e.target.value)} />
                <span className="mt-1 block text-xs text-slate-500">Optional — leave empty for in-person interviews and add the address in the notes.</span>
              </label>
              <label className="block">
                <span className={caption}>Notes for candidates (optional)</span>
                <textarea
                  rows={3}
                  maxLength={2000}
                  className={`${field} h-auto resize-y py-2.5`}
                  value={notes}
                  placeholder="e.g. Please join 5 minutes early with your camera on."
                  onChange={(e) => setNotes(e.target.value)}
                />
              </label>

              {start && selected.length > 0 && (
                <p className="flex items-start gap-2 rounded-xl bg-primary-50/70 p-3 text-sm text-primary-900">
                  <CalendarClock size={17} className="mt-0.5 shrink-0" />
                  <span>
                    {selected.length} candidate{selected.length === 1 ? "" : "s"} on {dateTime(start)}
                    {slot > 0 && lastEnd ? ` — last slot ends at ${timeOnly(lastEnd)}` : " — all at the same time"}.
                  </span>
                </p>
              )}

              <button
                type="submit"
                disabled={!selected.length || sending}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-primary-600 px-5 py-3 text-sm font-semibold text-white hover:bg-primary-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Send size={16} /> Schedule & send invitations ({selected.length})
              </button>
            </section>
          </div>

          {result && (
            <div className="border-t border-slate-100 px-5 py-4 text-sm sm:px-6">
              <p className="font-semibold text-slate-900">
                {result.scheduled.length} scheduled{result.skipped.length ? `, ${result.skipped.length} skipped` : ""}.
              </p>
              {result.skipped.length > 0 && (
                <ul className="mt-1 space-y-0.5 text-slate-600">
                  {result.skipped.map((s) => (
                    <li key={s.applicationId}>
                      {result.names[s.applicationId] || "Candidate"} — {s.reason}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </form>

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 sm:px-6">
            <div>
              <h2 className="text-lg font-bold text-slate-900">Scheduled interviews</h2>
              <p className="text-sm text-slate-500">Every invitation sent, with its time and email delivery.</p>
            </div>
            <div role="tablist" aria-label="Interview time" className="flex rounded-xl bg-slate-100 p-1">
              {(["UPCOMING", "PAST"] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  role="tab"
                  aria-selected={when === value}
                  onClick={() => setWhen(value)}
                  className={`rounded-lg px-3.5 py-1.5 text-sm font-semibold transition ${when === value ? "bg-white text-primary-700 shadow-sm" : "text-slate-600 hover:text-slate-900"}`}
                >
                  {value === "UPCOMING" ? "Upcoming" : "Past"} <span className="text-xs text-slate-400">{counts?.[value] ?? ""}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="border-b border-slate-100 px-5 py-3 sm:px-6">
            <label className="relative block max-w-md">
              <span className="sr-only">Search interviews</span>
              <Search size={16} className="pointer-events-none absolute left-3 top-3.5 text-slate-400" />
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Candidate name, email or position" className={`${field} pl-9`} />
            </label>
          </div>

          {list.error && <p className="m-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{list.error}</p>}

          <div className="overflow-x-auto">
            <table className={`w-full min-w-[880px] text-left text-sm ${list.loading ? "opacity-60" : ""}`}>
              <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3">Candidate</th>
                  <th className="px-3 py-3">Position</th>
                  <th className="px-3 py-3">Join time</th>
                  <th className="px-3 py-3">Meeting</th>
                  <th className="px-3 py-3">Invitation</th>
                  <th className="px-5 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {list.items.map((interview) => {
                  const at = new Date(interview.scheduledAt);
                  const { user: candidate } = interview.application;
                  return (
                    <tr key={interview.id} className="align-top">
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-3">
                          {candidate.imageUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={mediaUrl(candidate.imageUrl)} alt="" className="h-9 w-9 shrink-0 rounded-full object-cover" />
                          ) : (
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary-100 text-sm font-bold text-primary-700">
                              {candidate.name.charAt(0).toUpperCase()}
                            </span>
                          )}
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-slate-900">{candidate.name}</p>
                            <p className="truncate text-xs text-slate-500">{candidate.email}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3 text-slate-700">{interview.application.job.title}</td>
                      <td className="whitespace-nowrap px-3 py-3">
                        <p className="font-semibold text-slate-800">{dateTime(at)}</p>
                        {interview.slotMinutes && (
                          <p className="text-xs text-slate-500">until {timeOnly(new Date(at.getTime() + interview.slotMinutes * 60_000))}</p>
                        )}
                      </td>
                      <td className="max-w-[220px] px-3 py-3 text-xs">
                        {interview.meetingUrl ? (
                          <a href={interview.meetingUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 break-all font-semibold text-primary-700 hover:underline">
                            <ExternalLink size={13} className="shrink-0" /> Join link
                          </a>
                        ) : (
                          <span className="text-slate-400">No link</span>
                        )}
                        {interview.notes && <p className="mt-1 line-clamp-2 text-slate-500" title={interview.notes}>{interview.notes}</p>}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3">
                        {interview.email ? (
                          <span
                            title={interview.email.lastError || undefined}
                            className={`rounded-lg px-2 py-1 text-xs font-semibold ${EMAIL_STYLES[interview.email.status] || EMAIL_STYLES.SKIPPED}`}
                          >
                            {EMAIL_LABELS[interview.email.status] || interview.email.status}
                          </span>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-5 py-3">
                        <Status value={interview.application.status} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!list.loading && !list.items.length && (
              <p className="px-6 py-12 text-center text-sm text-slate-500">
                {when === "UPCOMING" ? "No upcoming interviews." : "No past interviews."}
              </p>
            )}
          </div>
          <Pagination
            page={list.page}
            pageSize={list.pageSize}
            total={list.total}
            onPageChange={list.setPage}
            onPageSizeChange={list.setPageSize}
            loading={list.loading}
            label="interviews"
          />
        </section>
      </div>

      {picking && <InterviewCandidatesModal selected={selected} onChange={setSelected} onClose={() => setPicking(false)} />}

      {confirming && start && (
        <Modal
          title={`Send ${selected.length} interview invitation${selected.length === 1 ? "" : "s"}?`}
          subtitle={`Starting ${dateTime(start)}${slot > 0 ? `, ${slot} minutes per candidate` : ", everyone at the same time"}`}
          onClose={() => !sending && setConfirming(false)}
          locked={sending}
          footer={
            <div className="flex justify-end gap-2">
              <button type="button" disabled={sending} onClick={() => setConfirming(false)} className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">
                Back
              </button>
              <button type="button" disabled={sending} onClick={() => void send()} className="inline-flex items-center gap-2 rounded-xl bg-primary-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-primary-700 disabled:opacity-50">
                {sending ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />} Yes, send invitations
              </button>
            </div>
          }
        >
          <div className="space-y-3 p-5 text-sm">
            <p className="text-slate-600">
              Each candidate gets an email with {meetingUrl.trim() ? "the meeting link" : "the interview details"} and their joining time. Their applications move to the Interview stage.
            </p>
            <ol className="max-h-[50vh] divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">
              {selected.map((s, i) => (
                <li key={s.id} className="flex items-center justify-between gap-3 px-3 py-2">
                  <span className="min-w-0 truncate">
                    <span className="mr-2 text-xs font-bold text-slate-400">{i + 1}.</span>
                    <span className="font-semibold text-slate-900">{s.name}</span>
                  </span>
                  <span className="shrink-0 text-xs font-semibold text-slate-700">{timeOnly(slotFor(i)!)}</span>
                </li>
              ))}
            </ol>
          </div>
        </Modal>
      )}
    </AdminGate>
  );
}
