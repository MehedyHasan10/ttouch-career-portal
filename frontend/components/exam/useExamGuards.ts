"use client";

import { useEffect, useRef, useState } from "react";

// Browser-side exam protections. These deter and detect; they cannot stop
// OS-level screenshots, screen recording or a second device. Detected
// events are reported to the server, which decides what counts.

export type ExamPolicy = {
  copyPasteProtection: boolean;
  contextMenuProtection: boolean;
  screenshotDeterrence: boolean;
  watermark: boolean;
  requireFullscreen: boolean;
  detectTabSwitch: boolean;
  allowDesktop: boolean;
  allowMobile: boolean;
  allowTablet: boolean;
  maxViolations: number;
  autoSubmit: boolean;
  warningMessage: string;
};

export type GuardEvent =
  | "TAB_HIDDEN"
  | "WINDOW_BLUR"
  | "FULLSCREEN_EXIT"
  | "SCREENSHOT_KEY"
  | "COPY_BLOCKED"
  | "PASTE_BLOCKED"
  | "CUT_BLOCKED"
  | "CONTEXT_MENU_BLOCKED"
  | "DRAG_BLOCKED"
  | "PRINT_BLOCKED"
  | "SHORTCUT_BLOCKED";

const LEAVING_EVENTS = new Set<GuardEvent>(["TAB_HIDDEN", "WINDOW_BLUR", "FULLSCREEN_EXIT"]);

type WebkitDocument = Document & {
  webkitFullscreenEnabled?: boolean;
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => void;
};
type WebkitElement = HTMLElement & { webkitRequestFullscreen?: () => void };

export function fullscreenSupported() {
  if (typeof document === "undefined") return false;
  const d = document as WebkitDocument;
  return Boolean(d.fullscreenEnabled || d.webkitFullscreenEnabled);
}

export function isFullscreen() {
  const d = document as WebkitDocument;
  return Boolean(d.fullscreenElement || d.webkitFullscreenElement);
}

/** Must be called from a user gesture (click/tap). Failures are ignored. */
export async function enterFullscreen() {
  if (!fullscreenSupported() || isFullscreen()) return;
  const el = document.documentElement as WebkitElement;
  try {
    if (el.requestFullscreen) await el.requestFullscreen({ navigationUI: "hide" });
    else el.webkitRequestFullscreen?.();
  } catch {
    // The browser refused (e.g. not triggered by a click); the overlay asks again.
  }
}

export async function exitFullscreen() {
  if (!isFullscreen()) return;
  const d = document as WebkitDocument;
  try {
    if (d.exitFullscreen) await d.exitFullscreen();
    else d.webkitExitFullscreen?.();
  } catch {
    // Already left.
  }
}

/** Touch-first device (phone/tablet): window blur is unreliable there. */
export const isTouchDevice = () =>
  typeof window !== "undefined" &&
  window.matchMedia("(pointer: coarse)").matches &&
  !window.matchMedia("(any-pointer: fine)").matches;

const isEditable = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.isContentEditable || ["TEXTAREA", "INPUT"].includes(target.tagName));

/**
 * Installs the exam protections while `active`, and reports detected events
 * through `onEvent`. Returns what the page needs to hide the questions.
 */
export function useExamGuards({
  active,
  policy,
  onEvent,
}: {
  active: boolean;
  policy: ExamPolicy | null;
  onEvent: (type: GuardEvent, details?: Record<string, string | number | boolean>) => void;
}) {
  const [hidden, setHidden] = useState(false);
  const [blurred, setBlurred] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [flash, setFlash] = useState(false);
  const quietUntil = useRef(0);
  const lastReport = useRef<Partial<Record<GuardEvent, number>>>({});
  const report = useRef(onEvent);
  report.current = onEvent;

  useEffect(() => {
    if (!active || !policy) return;
    const touch = isTouchDevice();
    // Starting, resuming or (re)entering full screen can fire focus events.
    quietUntil.current = Date.now() + 2000;
    setHidden(document.hidden);
    setBlurred(!document.hasFocus());
    setFullscreen(isFullscreen());

    const send = (type: GuardEvent, details?: Record<string, string | number | boolean>) => {
      const now = Date.now();
      if (LEAVING_EVENTS.has(type) && now < quietUntil.current) return;
      // Leaving events within 1.5 s are one incident; blocked actions are
      // reported at most every 3 s each so holding a key doesn't flood.
      const gap = LEAVING_EVENTS.has(type) || type === "SCREENSHOT_KEY" ? 1500 : 3000;
      if (now - (lastReport.current[type] ?? 0) < gap) return;
      lastReport.current[type] = now;
      report.current(type, details);
    };

    const flashOverlay = () => {
      setFlash(true);
      window.setTimeout(() => setFlash(false), 1500);
    };

    const onVisibility = () => {
      setHidden(document.hidden);
      if (document.hidden && policy.detectTabSwitch) send("TAB_HIDDEN");
    };

    const onBlur = () => {
      setBlurred(true);
      if (touch || !policy.detectTabSwitch) return;
      // A tab switch also blurs; report it once, as TAB_HIDDEN.
      window.setTimeout(() => {
        if (!document.hidden && !document.hasFocus()) send("WINDOW_BLUR");
      }, 300);
    };
    const onFocus = () => setBlurred(false);

    const onFullscreenChange = () => {
      const fs = isFullscreen();
      setFullscreen(fs);
      if (fs) quietUntil.current = Date.now() + 1500;
      else if (policy.requireFullscreen && fullscreenSupported()) send("FULLSCREEN_EXIT");
    };

    const blockClipboard = (type: GuardEvent) => (event: Event) => {
      event.preventDefault();
      send(type);
    };
    const onCopy = blockClipboard("COPY_BLOCKED");
    const onCut = blockClipboard("CUT_BLOCKED");
    const onPaste = blockClipboard("PASTE_BLOCKED");
    const onDrag = (event: Event) => {
      event.preventDefault();
      if (event.type !== "dragover") send("DRAG_BLOCKED");
    };
    // Covers mobile keyboard paste suggestions and the long-press "Paste".
    const onBeforeInput = (event: InputEvent) => {
      if (/^insertFrom(Paste|Drop|Yank)/.test(event.inputType)) {
        event.preventDefault();
        send("PASTE_BLOCKED");
      }
    };
    const onContextMenu = (event: Event) => {
      event.preventDefault();
      send("CONTEXT_MENU_BLOCKED");
    };
    const onSelectStart = (event: Event) => {
      if (!isEditable(event.target)) event.preventDefault();
    };

    const onKeyDown = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      const mod = event.ctrlKey || event.metaKey;
      if (policy.copyPasteProtection) {
        if ((mod && ["c", "x", "v"].includes(key)) || (key === "insert" && (event.shiftKey || event.ctrlKey))) {
          event.preventDefault();
          send("SHORTCUT_BLOCKED", { key: `${mod ? "Ctrl/Cmd+" : event.shiftKey ? "Shift+" : ""}${event.key}` });
          return;
        }
        if (mod && key === "a" && !isEditable(event.target)) event.preventDefault();
      }
      if (policy.screenshotDeterrence) {
        if (mod && key === "p") {
          event.preventDefault();
          send("PRINT_BLOCKED");
          return;
        }
        if (mod && key === "s") {
          event.preventDefault();
          send("SHORTCUT_BLOCKED", { key: "Ctrl/Cmd+S" });
          return;
        }
        // macOS screenshot shortcuts (usually caught by the OS first).
        if (event.metaKey && event.shiftKey && ["3", "4", "5", "6"].includes(key)) {
          flashOverlay();
          send("SCREENSHOT_KEY", { key: `Cmd+Shift+${event.key}` });
          return;
        }
        if (key === "f12" || (mod && event.shiftKey && ["i", "j", "c"].includes(key))) {
          event.preventDefault();
          send("SHORTCUT_BLOCKED", { key: "Developer tools" });
        }
      }
    };
    // Windows only reports Print Screen on key release.
    const onKeyUp = (event: KeyboardEvent) => {
      if (!policy.screenshotDeterrence || event.key !== "PrintScreen") return;
      flashOverlay();
      send("SCREENSHOT_KEY", { key: "PrintScreen" });
      // Best effort: replace what may have been copied.
      void navigator.clipboard?.writeText?.("Screenshots of this exam are not allowed.").catch(() => {});
    };
    const onBeforePrint = () => send("PRINT_BLOCKED");

    const listeners: [EventTarget, string, EventListener, boolean?][] = [
      [document, "visibilitychange", onVisibility],
      [window, "blur", onBlur],
      [window, "focus", onFocus],
      [document, "fullscreenchange", onFullscreenChange],
      [document, "webkitfullscreenchange", onFullscreenChange],
      [document, "keydown", onKeyDown as EventListener, true],
      [window, "keyup", onKeyUp as EventListener, true],
    ];
    if (policy.copyPasteProtection)
      listeners.push(
        [document, "copy", onCopy, true],
        [document, "cut", onCut, true],
        [document, "paste", onPaste, true],
        [document, "beforeinput", onBeforeInput as EventListener, true],
        [document, "dragstart", onDrag, true],
        [document, "dragover", onDrag, true],
        [document, "drop", onDrag, true],
        [document, "selectstart", onSelectStart, true],
      );
    if (policy.contextMenuProtection) listeners.push([document, "contextmenu", onContextMenu, true]);
    if (policy.screenshotDeterrence) listeners.push([window, "beforeprint", onBeforePrint]);

    for (const [target, type, handler, capture] of listeners) target.addEventListener(type, handler, capture);
    return () => {
      for (const [target, type, handler, capture] of listeners) target.removeEventListener(type, handler, capture);
    };
  }, [active, policy]);

  return {
    hidden,
    blurred,
    fullscreen,
    flash,
    /** Ignore leaving events for a moment (e.g. while re-entering full screen). */
    quiet: (ms: number) => {
      quietUntil.current = Date.now() + ms;
    },
  };
}
