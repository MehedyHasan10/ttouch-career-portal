"use client";

import { useEffect, useState } from "react";
import { useTheme } from "@/lib/theme";

const escapeXml = (value: string) =>
  value.replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[c]!);

/**
 * Repeated, faint, diagonal text with the candidate's name, reference and the
 * current time across the whole screen, so any photo or screenshot of the
 * exam identifies who took it and when. It deters; it cannot block capture.
 */
export default function Watermark({ name, reference }: { name: string; reference: string }) {
  const [now, setNow] = useState(() => new Date());
  const { resolved } = useTheme();
  // Text colour for the current theme (dark ink on light themes, light on dark).
  const [ink, setInk] = useState("#0f172a");
  useEffect(() => {
    setInk(getComputedStyle(document.documentElement).getPropertyValue("--watermark").trim() || "#0f172a");
  }, [resolved]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const stamp = now.toLocaleString([], { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  const line = escapeXml(`${name} · ID ${reference} · ${stamp}`);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="420" height="220"><text x="0" y="120" transform="rotate(-24 210 110)" fill="${ink}" fill-opacity="0.09" font-family="Arial, sans-serif" font-size="15" font-weight="600">${line}</text></svg>`;

  return (
    <div
      aria-hidden
      className="pointer-events-none fixed inset-0 z-[60] select-none print:hidden"
      style={{ backgroundImage: `url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}")`, backgroundRepeat: "repeat" }}
    />
  );
}
