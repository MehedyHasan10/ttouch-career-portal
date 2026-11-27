"use client";

import { useEffect, useState } from "react";
import { AlertCircle, Download, ExternalLink, Loader2, X } from "lucide-react";
import { API, request } from "@/lib/api";

export type PreviewableResume = {
  id: string;
  originalName: string;
  mimeType?: string;
};

const PDF = "application/pdf";
const DOCX =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

const DOCX_STYLES = `<style>
  body { font-family: system-ui, sans-serif; color: #0f172a; line-height: 1.6;
         max-width: 800px; margin: 0 auto; padding: 24px; font-size: 14px; }
  img { max-width: 100%; height: auto; }
  table { border-collapse: collapse; } td, th { border: 1px solid #e2e8f0; padding: 4px 8px; }
</style>`;

function guessType(resume: PreviewableResume) {
  if (resume.mimeType) return resume.mimeType;
  const name = resume.originalName.toLowerCase();
  if (name.endsWith(".pdf")) return PDF;
  if (name.endsWith(".docx")) return DOCX;
  return "";
}

export default function CvPreviewModal({
  resume,
  onClose,
}: {
  resume: PreviewableResume;
  onClose: () => void;
}) {
  const type = guessType(resume);
  const [pdfUrl, setPdfUrl] = useState("");
  const [html, setHtml] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    let objectUrl = "";

    async function load() {
      try {
        if (type === PDF) {
          // The API disallows cross-origin framing, so load it as a same-origin blob.
          const response = await fetch(`${API}/api/resumes/${resume.id}/preview`, {
            credentials: "include",
          });
          if (!response.ok) throw new Error("Unable to load CV preview");
          objectUrl = URL.createObjectURL(
            new Blob([await response.blob()], { type: PDF }),
          );
          if (active) setPdfUrl(objectUrl);
          else URL.revokeObjectURL(objectUrl);
        } else if (type === DOCX) {
          const data = await request<{ html: string }>(
            `/resumes/${resume.id}/preview-html`,
          );
          if (active) setHtml(DOCX_STYLES + data.html);
        } else {
          throw new Error("Preview is not available for this file type. Please download it instead.");
        }
      } catch (err) {
        if (active)
          setError(err instanceof Error ? err.message : "Unable to load CV preview");
      } finally {
        if (active) setLoading(false);
      }
    }

    void load();

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [resume.id, type]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = overflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 sm:p-6"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Preview of ${resume.originalName}`}
    >
      <div
        className="flex h-full w-full max-w-5xl flex-col overflow-hidden bg-white shadow-2xl sm:h-[90vh] sm:rounded-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
          <p className="min-w-0 truncate text-sm font-semibold text-slate-900">
            {resume.originalName}
          </p>
          <div className="flex shrink-0 items-center gap-1">
            {pdfUrl && (
              <a
                href={pdfUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100"
              >
                <ExternalLink size={15} />
                <span className="hidden sm:inline">Open</span>
              </a>
            )}
            <a
              href={`${API}/api/resumes/${resume.id}/download`}
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100"
            >
              <Download size={15} />
              <span className="hidden sm:inline">Download</span>
            </a>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close preview"
              className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="relative flex-1 bg-slate-100">
          {loading && (
            <div className="absolute inset-0 flex items-center justify-center gap-2 text-sm text-slate-500">
              <Loader2 size={18} className="animate-spin" />
              Loading preview...
            </div>
          )}

          {error && (
            <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
              <AlertCircle size={32} className="text-rose-500" />
              <p className="text-sm text-slate-600">{error}</p>
            </div>
          )}

          {pdfUrl && (
            <iframe src={pdfUrl} title={resume.originalName} className="h-full w-full border-0" />
          )}

          {html && (
            <iframe
              srcDoc={html}
              sandbox=""
              title={resume.originalName}
              className="h-full w-full border-0 bg-white"
            />
          )}
        </div>
      </div>
    </div>
  );
}
