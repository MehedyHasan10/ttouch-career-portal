"use client";

import { useRef, useState, type ChangeEvent } from "react";
import { Camera, Loader2, RefreshCw, Trash2, UserRound } from "lucide-react";
import { compressImage } from "@/lib/imageCompression";

export default function ProfilePhotoInput({
  value,
  onChange,
  error,
  removable = true,
  busy: saving = false,
}: {
  value: string;
  onChange: (dataUrl: string) => void;
  error?: string;
  /** Mandatory photos on an existing account can be replaced, not removed. */
  removable?: boolean;
  /** Parent is persisting the photo. */
  busy?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [processing, setBusy] = useState(false);
  const busy = processing || saving;
  const [info, setInfo] = useState("");
  const [localError, setLocalError] = useState("");

  async function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // Reset so choosing the same file again still fires onChange.
    event.target.value = "";
    if (!file) return;

    setBusy(true);
    setLocalError("");
    try {
      const result = await compressImage(file);
      onChange(result.dataUrl);
      setInfo(
        `${(file.size / 1024 / 1024).toFixed(1)} MB → ${Math.round(
          result.bytes / 1024,
        )} KB ${result.mimeType === "image/webp" ? "WebP" : "JPEG"}`,
      );
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : "Unable to process this image");
    } finally {
      setBusy(false);
    }
  }

  function remove() {
    onChange("");
    setInfo("");
  }

  const message = localError || error;

  return (
    <div>
      <span className="mb-2 block text-sm font-semibold text-slate-700">
        Profile photo <span className="text-rose-600">*</span>
      </span>

      <div className="flex flex-col items-center gap-4 rounded-xl border border-dashed border-slate-300 p-4 sm:flex-row">
        <div className="relative flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-full bg-slate-100 text-slate-400">
          {value ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={value} alt="Profile photo preview" className="h-full w-full object-cover" />
          ) : (
            <UserRound size={40} />
          )}
          {busy && (
            <div className="absolute inset-0 flex items-center justify-center bg-white/70">
              <Loader2 className="animate-spin text-primary-700" size={24} />
            </div>
          )}
        </div>

        <div className="flex flex-1 flex-col items-center gap-2 sm:items-start">
          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={handleFile}
            disabled={busy}
          />

          {value ? (
            <div className="flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                disabled={busy}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:border-primary-300 hover:text-primary-700 disabled:opacity-60"
              >
                <RefreshCw size={14} /> Change
              </button>
              {removable && <button
                type="button"
                onClick={remove}
                disabled={busy}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-rose-600 hover:border-rose-300 disabled:opacity-60"
              >
                <Trash2 size={14} /> Remove
              </button>}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              disabled={busy}
              className="inline-flex items-center gap-2 rounded-lg bg-primary-50 px-4 py-2 text-sm font-semibold text-primary-700 hover:bg-primary-100 disabled:opacity-60"
            >
              <Camera size={16} /> {busy ? "Processing..." : "Upload photo"}
            </button>
          )}

          <p className="text-center text-xs text-slate-500 sm:text-left">
            {processing
              ? "Optimising your photo..."
              : saving
              ? "Saving..."
              : info || "Any size image. It will be optimised automatically."}
          </p>
        </div>
      </div>

      {message && <p className="mt-2 text-xs text-rose-600">{message}</p>}
    </div>
  );
}
