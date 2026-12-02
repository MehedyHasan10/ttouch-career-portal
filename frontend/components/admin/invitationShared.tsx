// Shared by the exam invitation modal's Applications and Talent Pool tabs.

export type InvitationState = {
  id: string;
  status: "PENDING" | "SENT" | "FAILED";
  sentAt: string | null;
  lastError: string | null;
  sendCount: number;
};

/** The candidate's invitation to this exam through the other source. */
export type InvitedElsewhere = { source: "APPLICATION" | "TALENT_POOL"; status: string };

export const APPLICATION_STATUSES: Record<string, string> = {
  APPLIED: "Applied",
  SHORTLISTED: "Shortlisted",
  EXAM_INVITED: "Exam invited",
  EXAM_COMPLETED: "Exam completed",
  EXAM_PASSED: "Exam passed",
  EXAM_FAILED: "Exam failed",
  INTERVIEW: "Interview",
  REJECTED: "Rejected",
  HIRED: "Hired",
};

export function InvitationBadge({ invitation, elsewhere }: { invitation: InvitationState | null; elsewhere?: InvitedElsewhere | null }) {
  if (!invitation && elsewhere)
    return (
      <span
        title="This candidate was already invited to this exam the other way, so they won't be invited twice."
        className="whitespace-nowrap rounded-lg bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-600"
      >
        Invited via {elsewhere.source === "TALENT_POOL" ? "talent pool" : "application"}
      </span>
    );
  if (!invitation) return <span className="text-xs text-slate-400">Not invited</span>;
  const styles = {
    SENT: "bg-emerald-50 text-emerald-700",
    PENDING: "bg-amber-50 text-amber-700",
    FAILED: "bg-rose-50 text-rose-700",
  }[invitation.status];
  const label = { SENT: "Invited", PENDING: "Sending", FAILED: "Failed" }[invitation.status];
  return (
    <span
      title={invitation.lastError || (invitation.sentAt ? `Sent ${new Date(invitation.sentAt).toLocaleString()}` : undefined)}
      className={`whitespace-nowrap rounded-lg px-2 py-1 text-xs font-semibold ${styles}`}
    >
      {label}
    </span>
  );
}
