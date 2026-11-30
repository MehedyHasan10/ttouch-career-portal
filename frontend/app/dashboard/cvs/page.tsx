"use client";

import { useEffect, useRef, useState, type ChangeEvent } from "react";
import toast from "react-hot-toast";
import {
  AlertCircle,
  Check,
  Download,
  Eye,
  FileText,
  Loader2,
  Pencil,
  Sparkles,
  Star,
  UploadCloud,
  X,
} from "lucide-react";
import { API, patch, post, request } from "@/lib/api";
import { MAX_CVS, PHONE_PATTERN, validateCvFile } from "@/lib/candidateFields";
import PageHeader from "@/components/candidate/PageHeader";
import CvPreviewModal, { type PreviewableResume } from "@/components/CvPreviewModal";

type Resume = {
  id: string;
  originalName: string;
  mimeType: string;
  size: number;
  createdAt: string;
  isDefault: boolean;
};

type ParsedFields = Partial<
  Record<"name" | "phone" | "headline" | "skills" | "education" | "experience", string>
>;

const FIELD_LABELS: Record<keyof ParsedFields, string> = {
  name: "Full name",
  phone: "Phone",
  headline: "Headline",
  skills: "Skills",
  education: "Education",
  experience: "Experience",
};

function fileKind(resume: Resume) {
  if (resume.mimeType === "application/pdf") return "PDF";
  if (resume.mimeType.includes("wordprocessingml")) return "DOCX";
  return "FILE";
}

function formatSize(bytes: number) {
  return bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function splitName(name: string) {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ""];
}

export default function MyCvs() {
  const [resumes, setResumes] = useState<Resume[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [uploading, setUploading] = useState(false);
  const [preview, setPreview] = useState<PreviewableResume | null>(null);
  const [renaming, setRenaming] = useState<{ id: string; value: string } | null>(null);
  const [savingId, setSavingId] = useState("");
  const [parsed, setParsed] = useState<ParsedFields | null>(null);
  const [applyingParsed, setApplyingParsed] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const remaining = MAX_CVS - resumes.length;
  const canUpload = remaining > 0;

  useEffect(() => {
    request<Resume[]>("/resumes/mine")
      .then(setResumes)
      .catch((err) =>
        setLoadError(err instanceof Error ? err.message : "Unable to load your CVs"),
      )
      .finally(() => setLoading(false));
  }, []);

  async function handleUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    if (!canUpload) {
      toast.error(`You can upload a maximum of ${MAX_CVS} CVs`);
      return;
    }
    const problem = validateCvFile(file);
    if (problem) {
      toast.error(problem);
      return;
    }

    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("cv", file);
      const created = await request<Resume & { parsed?: { fields?: ParsedFields } | null }>(
        "/resumes",
        { method: "POST", body: formData },
      );
      const { parsed: extracted, ...resume } = created;
      setResumes((prev) =>
        resume.isDefault ? [resume, ...prev] : [...prev, resume],
      );
      const fields = Object.fromEntries(
        Object.entries(extracted?.fields || {}).filter(
          ([key, value]) => key in FIELD_LABELS && typeof value === "string" && value.trim(),
        ),
      ) as ParsedFields;
      setParsed(Object.keys(fields).length ? fields : null);
      toast.success("CV uploaded and added to the talent pool");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Unable to upload CV");
    } finally {
      setUploading(false);
    }
  }

  async function saveRename() {
    if (!renaming) return;
    const resume = resumes.find((r) => r.id === renaming.id);
    if (!resume) return;
    const name = renaming.value.trim();
    if (!name) {
      toast.error("Enter a name");
      return;
    }
    if (name + splitName(resume.originalName)[1] === resume.originalName) {
      setRenaming(null);
      return;
    }

    setSavingId(resume.id);
    try {
      const updated = await patch("/resumes/" + resume.id, {
        name: name + splitName(resume.originalName)[1],
      });
      setResumes((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      setRenaming(null);
      toast.success("CV renamed");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Unable to rename CV");
    } finally {
      setSavingId("");
    }
  }

  async function makeDefault(resume: Resume) {
    setSavingId(resume.id);
    try {
      setResumes(await post(`/resumes/${resume.id}/default`, {}));
      toast.success(`"${resume.originalName}" is now your default CV`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Unable to set default CV");
    } finally {
      setSavingId("");
    }
  }

  async function applyParsed() {
    if (!parsed) return;
    setApplyingParsed(true);
    try {
      const body: Record<string, string> = {};
      for (const [key, value] of Object.entries(parsed)) {
        if (!value) continue;
        if (key === "phone" && !PHONE_PATTERN.test(value.trim())) continue;
        if (key === "name" && value.trim().length < 2) continue;
        body[key] = value.trim();
      }
      await patch("/profile", body);
      setParsed(null);
      toast.success("Profile updated from your CV");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Unable to update profile");
    } finally {
      setApplyingParsed(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        title="My CVs"
        description="Upload up to 3 CVs. CVs can't be deleted or replaced, so choose carefully."
      />

      <section className="mb-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-semibold text-slate-900">
              CV uploads{" "}
              <span className={canUpload ? "text-primary-700" : "text-amber-700"}>
                ({loading ? "–" : resumes.length}/{MAX_CVS})
              </span>
            </p>
            <div className="mt-2 flex gap-1.5" aria-hidden="true">
              {Array.from({ length: MAX_CVS }, (_, i) => (
                <span
                  key={i}
                  className={`h-2 w-12 rounded-full ${i < resumes.length ? "bg-primary-600" : "bg-slate-200"}`}
                />
              ))}
            </div>
            <p className="mt-2 text-xs text-slate-500">
              {canUpload
                ? `PDF or DOCX, maximum 5MB. ${remaining} upload${remaining === 1 ? "" : "s"} remaining.`
                : "You've reached the upload limit. You can still rename your CVs or change the default."}
            </p>
          </div>

          <input
            ref={fileInput}
            type="file"
            accept=".pdf,.docx"
            className="hidden"
            onChange={handleUpload}
          />
          <button
            type="button"
            onClick={() => fileInput.current?.click()}
            disabled={!canUpload || uploading || loading}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary-700 px-5 py-3 text-sm font-semibold text-white hover:bg-primary-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {uploading ? <Loader2 size={17} className="animate-spin" /> : <UploadCloud size={17} />}
            {uploading ? "Uploading..." : "Upload CV"}
          </button>
        </div>
      </section>

      {parsed && (
        <section className="mb-6 rounded-2xl border border-primary-200 bg-primary-50/60 p-5 sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2">
              <Sparkles size={19} className="text-primary-700" />
              <h2 className="font-bold text-slate-900">Details found in your CV</h2>
            </div>
            <button
              type="button"
              onClick={() => setParsed(null)}
              aria-label="Dismiss suggestions"
              className="rounded-lg p-1.5 text-slate-500 hover:bg-white"
            >
              <X size={16} />
            </button>
          </div>
          <p className="mt-1 text-sm text-slate-600">
            Extraction is best effort. Review before applying it to your profile.
          </p>
          <dl className="mt-4 grid gap-3 sm:grid-cols-2">
            {(Object.keys(parsed) as (keyof ParsedFields)[]).map((key) => (
              <div key={key} className="rounded-lg border border-primary-100 bg-white p-3">
                <dt className="text-xs font-bold uppercase text-primary-700">{FIELD_LABELS[key]}</dt>
                <dd className="mt-1 line-clamp-4 whitespace-pre-wrap break-words text-sm text-slate-700">
                  {parsed[key]}
                </dd>
              </div>
            ))}
          </dl>
          <button
            type="button"
            onClick={applyParsed}
            disabled={applyingParsed}
            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-primary-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-800 disabled:opacity-60"
          >
            {applyingParsed ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />}
            Apply to my profile
          </button>
        </section>
      )}

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        {loading ? (
          <div className="flex items-center justify-center gap-2 p-12 text-sm text-slate-500">
            <Loader2 size={17} className="animate-spin" /> Loading CVs...
          </div>
        ) : loadError ? (
          <div className="flex items-center gap-2 p-6 text-sm text-rose-700">
            <AlertCircle size={17} /> {loadError}
          </div>
        ) : resumes.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <FileText size={34} className="mx-auto text-slate-300" />
            <p className="mt-3 font-semibold text-slate-900">No CVs yet</p>
            <p className="mt-1 text-sm text-slate-500">Upload your first CV to start applying.</p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {resumes.map((resume) => {
              const editing = renaming?.id === resume.id;
              const busy = savingId === resume.id;
              const [, extension] = splitName(resume.originalName);
              return (
                <li key={resume.id} className="flex flex-col gap-3 px-5 py-4 sm:px-6 lg:flex-row lg:items-center">
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary-50 text-[10px] font-bold text-primary-700">
                      {fileKind(resume)}
                    </div>
                    <div className="min-w-0 flex-1">
                      {editing ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            void saveRename();
                          }}
                          className="flex items-center gap-2"
                        >
                          <div className="flex min-w-0 flex-1 items-center rounded-lg border border-primary-300 bg-white focus-within:ring-4 focus-within:ring-primary-50">
                            <input
                              autoFocus
                              value={renaming.value}
                              maxLength={120 - extension.length}
                              onChange={(e) => setRenaming({ id: resume.id, value: e.target.value })}
                              onKeyDown={(e) => e.key === "Escape" && setRenaming(null)}
                              aria-label="CV name"
                              className="min-w-0 flex-1 bg-transparent px-3 py-2 text-sm outline-none"
                            />
                            <span className="pr-3 text-sm text-slate-400">{extension}</span>
                          </div>
                          <button
                            type="submit"
                            disabled={busy}
                            aria-label="Save name"
                            className="rounded-lg bg-primary-700 p-2 text-white hover:bg-primary-800 disabled:opacity-60"
                          >
                            {busy ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />}
                          </button>
                          <button
                            type="button"
                            onClick={() => setRenaming(null)}
                            aria-label="Cancel rename"
                            className="rounded-lg border border-slate-200 p-2 text-slate-500 hover:bg-slate-50"
                          >
                            <X size={16} />
                          </button>
                        </form>
                      ) : (
                        <>
                          <div className="flex min-w-0 items-center gap-2">
                            <p className="truncate font-semibold text-slate-900">{resume.originalName}</p>
                            {resume.isDefault && (
                              <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                                Default
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 text-xs text-slate-500">
                            Uploaded {new Date(resume.createdAt).toLocaleDateString("en-GB")} · {formatSize(resume.size)}
                          </p>
                        </>
                      )}
                    </div>
                  </div>

                  {!editing && (
                    <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap lg:shrink-0">
                      <button
                        type="button"
                        onClick={() => setPreview(resume)}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-primary-700 px-3 py-2 text-xs font-semibold text-white hover:bg-primary-800"
                      >
                        <Eye size={14} /> Preview
                      </button>
                      <a
                        href={`${API}/api/resumes/${resume.id}/download`}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:border-primary-300"
                      >
                        <Download size={14} /> Download
                      </a>
                      <button
                        type="button"
                        onClick={() => setRenaming({ id: resume.id, value: splitName(resume.originalName)[0] })}
                        disabled={Boolean(savingId)}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:border-primary-300 disabled:opacity-60"
                      >
                        <Pencil size={14} /> Rename
                      </button>
                      <button
                        type="button"
                        onClick={() => makeDefault(resume)}
                        disabled={resume.isDefault || Boolean(savingId)}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:border-primary-300 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {busy ? <Loader2 size={14} className="animate-spin" /> : <Star size={14} />}
                        {resume.isDefault ? "Default" : "Set default"}
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {preview && <CvPreviewModal resume={preview} onClose={() => setPreview(null)} />}
    </div>
  );
}
