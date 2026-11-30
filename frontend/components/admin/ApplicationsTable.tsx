"use client";
import { API } from "@/lib/api";
import { applicationStatuses, Empty, input, Item, Status } from "./ui";
export default function ApplicationsTable({
  apps,
  onChange,
}: {
  apps: Item[];
  onChange: (id: string, status: string) => void;
}) {
  if (!apps.length) return <Empty>No applications found.</Empty>;
  return (
    <div className="w-full overflow-x-auto">
      <table className="w-full min-w-[720px] text-left text-sm">
        <thead className="bg-slate-50 text-xs uppercase text-slate-500">
          <tr>
            {["Candidate", "Position", "Status", "Resume", "Update Stage"].map(
              (h) => (
                <th key={h} className="px-4 py-3">
                  {h}
                </th>
              ),
            )}
          </tr>
        </thead>
        <tbody>
          {apps.map((app) => (
            <tr key={app.id} className="border-t border-slate-100">
              <td className="px-4 py-4">
                <strong className="block text-slate-800">
                  {app.user?.name || "Candidate"}
                </strong>
                <span className="text-xs text-slate-500">
                  {app.user?.email}
                </span>
              </td>
              <td className="px-4 py-4">
                {app.job?.title || "—"}
                {app.shift && (
                  <span className="mt-1 block text-xs font-medium text-primary-700">
                    Shift: {app.shift}
                  </span>
                )}
                {(app.lastDegree || app.passingYear) && (
                  <span className="mt-1 block text-xs text-slate-500">
                    {[app.lastDegree, app.passingYear].filter(Boolean).join(" · ")}
                  </span>
                )}
                {app.skills?.length > 0 && (
                  <span className="mt-1 flex max-w-xs flex-wrap gap-1">
                    {app.skills.map((skill: string) => (
                      <span
                        key={skill}
                        className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600"
                      >
                        {skill}
                      </span>
                    ))}
                  </span>
                )}
              </td>
              <td className="px-4 py-4">
                <Status value={app.status} />
              </td>
              <td className="px-4 py-4">
                {app.resume?.id ? (
                  <a
                    className="font-semibold text-primary-700 hover:underline"
                    href={`${API}/api/resumes/${app.resume.id}/download`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Download CV
                  </a>
                ) : (
                  "—"
                )}
              </td>
              <td className="px-4 py-4">
                <select
                  className={input}
                  value={app.status}
                  onChange={(event) => onChange(app.id, event.target.value)}
                >
                  {applicationStatuses.map((status) => (
                    <option key={status} value={status}>
                      {status}
                    </option>
                  ))}
                </select>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
