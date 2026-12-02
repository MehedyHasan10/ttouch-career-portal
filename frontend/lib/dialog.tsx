"use client";

import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, HelpCircle, Info, Link2 } from "lucide-react";

// In-app confirm / prompt / alert dialogs, used instead of the browser's own
// pop-ups so they match the portal (and its theme). Each call returns a
// promise, e.g.  if (!(await dialog.confirm({ title: "Publish?" }))) return;

type Tone = "default" | "danger";

type BaseOptions = {
  title: string;
  message?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: Tone;
};

type PromptOptions = BaseOptions & {
  inputLabel?: string;
  defaultValue?: string;
  placeholder?: string;
  inputType?: "text" | "url" | "email";
  /** Error message for an invalid value, or null when it can be accepted. */
  validate?: (value: string) => string | null;
};

type Request = { id: number } & (
  | { kind: "confirm"; options: BaseOptions; resolve: (value: boolean) => void }
  | { kind: "prompt"; options: PromptOptions; resolve: (value: string | null) => void }
  | { kind: "alert"; options: BaseOptions; resolve: () => void }
);

let nextId = 0;

type DialogApi = {
  confirm: (options: BaseOptions) => Promise<boolean>;
  prompt: (options: PromptOptions) => Promise<string | null>;
  alert: (options: BaseOptions) => Promise<void>;
};

const DialogContext = createContext<DialogApi | null>(null);

export function DialogProvider({ children }: { children: ReactNode }) {
  // One dialog at a time; later requests wait their turn.
  const [queue, setQueue] = useState<Request[]>([]);
  const api = useMemo<DialogApi>(
    () => ({
      confirm: (options) => new Promise((resolve) => setQueue((q) => [...q, { id: ++nextId, kind: "confirm", options, resolve }])),
      prompt: (options) => new Promise((resolve) => setQueue((q) => [...q, { id: ++nextId, kind: "prompt", options, resolve }])),
      alert: (options) => new Promise((resolve) => setQueue((q) => [...q, { id: ++nextId, kind: "alert", options, resolve }])),
    }),
    [],
  );
  const current = queue[0];
  const finish = useCallback(() => setQueue((q) => q.slice(1)), []);

  return (
    <DialogContext.Provider value={api}>
      {children}
      {current && <DialogCard key={current.id} request={current} onDone={finish} />}
    </DialogContext.Provider>
  );
}

export function useDialog() {
  const ctx = useContext(DialogContext);
  if (!ctx) throw new Error("useDialog must be used inside DialogProvider");
  return ctx;
}

const ICONS = {
  confirm: { default: HelpCircle, danger: AlertTriangle },
  prompt: { default: Link2, danger: AlertTriangle },
  alert: { default: Info, danger: AlertTriangle },
};

function DialogCard({ request, onDone }: { request: Request; onDone: () => void }) {
  const { options, kind } = request;
  const tone = options.tone ?? "default";
  const titleId = useId();
  const messageId = useId();
  const [value, setValue] = useState(kind === "prompt" ? (request.options as PromptOptions).defaultValue ?? "" : "");
  const [error, setError] = useState<string | null>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const settled = useRef(false);

  const settle = useCallback(
    (accepted: boolean) => {
      if (settled.current) return;
      settled.current = true;
      if (request.kind === "confirm") request.resolve(accepted);
      else if (request.kind === "prompt") request.resolve(accepted ? value : null);
      else request.resolve();
      onDone();
    },
    [request, value, onDone],
  );

  // Escape cancels this dialog only (not a window underneath it).
  const settleRef = useRef(settle);
  settleRef.current = settle;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      settleRef.current(false);
    };
    window.addEventListener("keydown", onKey, true);
    const previous = document.activeElement as HTMLElement | null;
    (inputRef.current ?? confirmRef.current)?.focus();
    if (inputRef.current) inputRef.current.select();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey, true);
      document.body.style.overflow = overflow;
      previous?.focus?.();
    };
  }, []);

  function submit(e: FormEvent) {
    e.preventDefault();
    if (kind === "prompt") {
      const problem = (options as PromptOptions).validate?.(value) ?? null;
      if (problem) {
        setError(problem);
        inputRef.current?.focus();
        return;
      }
    }
    settle(true);
  }

  const Icon = ICONS[kind][tone];
  const prompt = kind === "prompt" ? (options as PromptOptions) : null;

  return createPortal(
    <div className="fixed inset-0 z-[200] flex items-center justify-center p-4">
      <button type="button" aria-label="Cancel" tabIndex={-1} onClick={() => settle(false)} className="dialog-backdrop absolute inset-0 cursor-default bg-slate-950/50" />
      <form
        onSubmit={submit}
        noValidate
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={options.message ? messageId : undefined}
        className="dialog-card relative w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
      >
        <div className="flex gap-4 p-6">
          <span
            className={`grid h-11 w-11 shrink-0 place-items-center rounded-full ${
              tone === "danger" ? "bg-rose-50 text-rose-600" : "bg-primary-50 text-primary-600"
            }`}
          >
            <Icon size={22} />
          </span>
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="text-lg font-bold text-slate-900">
              {options.title}
            </h2>
            {options.message && (
              <div id={messageId} className="mt-1.5 text-sm leading-6 text-slate-600">
                {options.message}
              </div>
            )}
            {prompt && (
              <label className="mt-4 block">
                {prompt.inputLabel && <span className="mb-1.5 block text-sm font-semibold text-slate-700">{prompt.inputLabel}</span>}
                <input
                  ref={inputRef}
                  type={prompt.inputType ?? "text"}
                  value={value}
                  placeholder={prompt.placeholder}
                  onChange={(e) => {
                    setValue(e.target.value);
                    if (error) setError(null);
                  }}
                  aria-invalid={Boolean(error)}
                  className={`h-11 w-full rounded-xl border bg-white px-3.5 text-sm text-slate-800 outline-none focus:border-primary-400 focus:ring-4 focus:ring-primary-50 ${
                    error ? "border-rose-400" : "border-slate-200"
                  }`}
                />
                {error && <span className="mt-1 block text-xs font-medium text-rose-600">{error}</span>}
              </label>
            )}
          </div>
        </div>
        <div className="flex flex-col-reverse gap-2 border-t border-slate-100 bg-slate-50/70 px-6 py-4 sm:flex-row sm:justify-end">
          {kind !== "alert" && (
            <button
              type="button"
              onClick={() => settle(false)}
              className="inline-flex h-10 items-center justify-center rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              {options.cancelLabel ?? "Cancel"}
            </button>
          )}
          <button
            ref={confirmRef}
            type="submit"
            className={`inline-flex h-10 items-center justify-center rounded-xl px-5 text-sm font-semibold text-white ${
              tone === "danger" ? "bg-rose-600 hover:bg-rose-700" : "bg-primary-600 hover:bg-primary-700"
            }`}
          >
            {options.confirmLabel ?? (kind === "alert" ? "OK" : "Confirm")}
          </button>
        </div>
      </form>
    </div>,
    document.body,
  );
}
