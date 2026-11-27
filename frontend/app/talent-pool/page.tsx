
"use client";

import {
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import Link from "next/link";
import { request } from "@/lib/api";
import toast from "react-hot-toast";
import {
  ArrowRight,
  BriefcaseBusiness,
  CheckCircle2,
  FileText,
  ShieldCheck,
  UploadCloud,
  X,
} from "lucide-react";

const MAX_FILE_SIZE = 5 * 1024 * 1024;

export default function Talent() {
  const [file, setFile] = useState<File | null>(null);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  function handleFileChange(
    event: ChangeEvent<HTMLInputElement>
  ) {
    const selectedFile = event.target.files?.[0];

    if (!selectedFile) {
      setFile(null);
      return;
    }

    const extension = selectedFile.name
      .split(".")
      .pop()
      ?.toLowerCase();

    if (!["pdf", "docx"].includes(extension || "")) {
      toast.error("Only PDF and DOCX files are allowed");
      event.target.value = "";
      setFile(null);
      return;
    }

    if (selectedFile.size > MAX_FILE_SIZE) {
      toast.error("CV file must not exceed 5MB");
      event.target.value = "";
      setFile(null);
      return;
    }

    setFile(selectedFile);
    setSuccess(false);
  }

  function removeFile() {
    setFile(null);

    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (busy) return;

    if (!file) {
      toast.error("Please select a CV");
      return;
    }

    if (!consent) {
      toast.error("Please confirm your consent");
      return;
    }

    setBusy(true);

    try {
      const formData = new FormData();

      formData.append("cv", file);
      formData.append("consentTalentPool", "true");

      await request("/resumes", {
        method: "POST",
        body: formData,
      });

      toast.success("CV added to our future talent pool");

      setSuccess(true);
      setFile(null);
      setConsent(false);

      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Unable to upload your CV",
        { id: "talent-pool-error" }
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-8 pb-12">
      <section className="relative overflow-hidden rounded-3xl bg-slate-950 px-5 py-8 text-white sm:px-7 sm:py-10 md:px-10 md:py-14">
        <div className="pointer-events-none absolute -right-16 -top-20 h-72 w-72 rounded-full bg-indigo-500/20 blur-3xl" />

        <div className="relative max-w-2xl">
          <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-4 py-2 text-xs font-semibold text-indigo-200">
            <BriefcaseBusiness size={15} />
            TTouch Careers
          </div>

          <h1 className="text-3xl font-bold tracking-tight md:text-5xl">
            Join Our Talent Pool
          </h1>

          <p className="mt-5 text-sm leading-7 text-slate-300 md:text-base">
            Not seeing a suitable opening? Share your CV with
            our recruitment team and be considered for
            relevant opportunities in the future.
          </p>

          <Link
            href="/jobs"
            className="mt-7 inline-flex items-center gap-2 text-sm font-semibold text-indigo-200 hover:text-white"
          >
            Explore current openings
            <ArrowRight size={17} />
          </Link>
        </div>
      </section>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm md:p-8">
          {success && (
            <div
              role="status"
              className="mb-6 flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4"
            >
              <CheckCircle2
                size={21}
                className="shrink-0 text-emerald-600"
              />

              <div>
                <p className="font-semibold text-emerald-900">
                  CV submitted successfully
                </p>

                <p className="mt-1 text-sm text-emerald-700">
                  Your CV has been added to our talent pool
                  for future recruitment opportunities.
                </p>
              </div>
            </div>
          )}

          <div className="mb-7">
            <h2 className="text-xl font-bold text-slate-900">
              Submit Your CV
            </h2>

            <p className="mt-2 text-sm leading-6 text-slate-500">
              Upload your latest CV and provide your consent
              to join our candidate database.
            </p>
          </div>

          <form onSubmit={submit} className="space-y-6">
            <div>
              <label
                htmlFor="talent-cv"
                className="mb-3 block text-sm font-semibold text-slate-800"
              >
                Curriculum Vitae (CV)
                <span className="ml-1 text-rose-500">*</span>
              </label>

              <div className="rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50/70 p-6 text-center transition hover:border-indigo-300">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-700">
                  <UploadCloud size={27} />
                </div>

                <p className="mt-4 text-sm font-semibold text-slate-800">
                  Choose your CV file
                </p>

                <p className="mt-1 text-xs text-slate-500">
                  PDF or DOCX format · Maximum 5MB
                </p>

                <input
                  ref={fileInputRef}
                  id="talent-cv"
                  type="file"
                  accept=".pdf,.docx"
                  onChange={handleFileChange}
                  disabled={busy}
                  className="mt-5 block w-full cursor-pointer text-sm text-slate-600 file:mr-4 file:cursor-pointer file:rounded-lg file:border-0 file:bg-indigo-100 file:px-4 file:py-2.5 file:font-semibold file:text-indigo-700 hover:file:bg-indigo-200"
                />
              </div>

              {file && (
                <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-indigo-100 bg-indigo-50/60 p-4">
                  <div className="flex min-w-0 items-center gap-3">
                    <FileText
                      size={22}
                      className="shrink-0 text-indigo-700"
                    />

                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-800">
                        {file.name}
                      </p>

                      <p className="mt-1 text-xs text-slate-500">
                        {(file.size / (1024 * 1024)).toFixed(2)} MB
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={removeFile}
                    disabled={busy}
                    aria-label="Remove selected CV"
                    className="rounded-lg p-2 text-slate-500 hover:bg-white hover:text-rose-600 disabled:opacity-50"
                  >
                    <X size={18} />
                  </button>
                </div>
              )}
            </div>

            <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 p-4">
              <input
                type="checkbox"
                checked={consent}
                onChange={(event) =>
                  setConsent(event.target.checked)
                }
                disabled={busy}
                className="mt-1 h-4 w-4 shrink-0 accent-indigo-700"
              />

              <span className="text-sm leading-6 text-slate-600">
                I consent to TTouch retaining my CV and
                considering my profile for future recruitment
                opportunities.
                <span className="ml-1 text-rose-500">*</span>
              </span>
            </label>

            <button
              type="submit"
              disabled={busy || !file || !consent}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-indigo-700 px-5 text-sm font-bold text-white transition hover:bg-indigo-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy ? (
                "Uploading CV..."
              ) : (
                <>
                  <UploadCloud size={18} />
                  Submit CV
                  <ArrowRight size={17} />
                </>
              )}
            </button>
          </form>
        </section>

        <aside className="space-y-5">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h3 className="text-base font-bold text-slate-900">
              Why join our talent pool?
            </h3>

            <div className="mt-5 space-y-5">
              <div className="flex items-start gap-3">
                <BriefcaseBusiness
                  size={19}
                  className="shrink-0 text-indigo-700"
                />

                <div>
                  <p className="text-sm font-semibold text-slate-800">
                    Future opportunities
                  </p>
                  <p className="mt-1 text-xs leading-5 text-slate-500">
                    Be considered when suitable positions
                    become available.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <FileText
                  size={19}
                  className="shrink-0 text-indigo-700"
                />

                <div>
                  <p className="text-sm font-semibold text-slate-800">
                    One CV submission
                  </p>
                  <p className="mt-1 text-xs leading-5 text-slate-500">
                    Share your professional profile with
                    our recruitment team.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <ShieldCheck
                  size={19}
                  className="shrink-0 text-indigo-700"
                />

                <div>
                  <p className="text-sm font-semibold text-slate-800">
                    Consent-based
                  </p>
                  <p className="mt-1 text-xs leading-5 text-slate-500">
                    Your submission includes explicit consent
                    for future recruitment consideration.
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-2xl bg-slate-950 p-6 text-white">
            <h3 className="font-bold">
              Already found a suitable role?
            </h3>

            <p className="mt-3 text-sm leading-6 text-slate-300">
              Apply directly to an open position with your CV.
            </p>

            <Link
              href="/jobs"
              className="mt-5 inline-flex items-center gap-2 text-sm font-semibold text-indigo-300 hover:text-white"
            >
              Browse Jobs
              <ArrowRight size={16} />
            </Link>
          </div>
        </aside>
      </div>
    </div>
  );
}
