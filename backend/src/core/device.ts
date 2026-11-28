import type { Request } from "express";

export type DeviceInfo = {
  userAgent: string | null;
  browser: string;
  os: string;
  deviceType: "Mobile" | "Tablet" | "Desktop";
  ipAddress: string | null;
};

// Order matters: Edge and Opera also identify as Chrome, Chrome as Safari.
const BROWSERS: [RegExp, string][] = [
  [/Edg(?:e|A|iOS)?\/([\d.]+)/, "Edge"],
  [/(?:OPR|Opera)\/([\d.]+)/, "Opera"],
  [/SamsungBrowser\/([\d.]+)/, "Samsung Internet"],
  [/(?:Firefox|FxiOS)\/([\d.]+)/, "Firefox"],
  [/(?:Chrome|CriOS)\/([\d.]+)/, "Chrome"],
  [/Version\/([\d.]+).*Safari\//, "Safari"],
];

function parseOs(ua: string) {
  const android = ua.match(/Android ([\d.]+)/);
  if (android) return `Android ${android[1]}`;
  const ios = ua.match(/(?:iPhone|iPad|iPod).*? OS ([\d_]+)/);
  if (ios) return `iOS ${ios[1].replace(/_/g, ".")}`;
  if (/Windows NT 10/.test(ua)) return "Windows 10/11";
  const windows = ua.match(/Windows NT ([\d.]+)/);
  if (windows) return `Windows NT ${windows[1]}`;
  const mac = ua.match(/Mac OS X ([\d_]+)/);
  if (mac) return `macOS ${mac[1].replace(/_/g, ".")}`;
  if (/CrOS/.test(ua)) return "ChromeOS";
  if (/Linux/.test(ua)) return "Linux";
  return "Unknown OS";
}

function clientIp(req: Request) {
  const ip = req.ip || req.socket.remoteAddress || null;
  return ip?.replace(/^::ffff:/, "") || null;
}

/** Best-effort description of the device a request came from. */
export function describeDevice(req: Request): DeviceInfo {
  const ua = String(req.headers["user-agent"] || "").slice(0, 500);

  let browser = "Unknown browser";
  for (const [pattern, name] of BROWSERS) {
    const match = ua.match(pattern);
    if (match) {
      browser = `${name} ${match[1].split(".")[0]}`;
      break;
    }
  }

  const deviceType = /iPad|Tablet/.test(ua) || (/Android/.test(ua) && !/Mobile/.test(ua))
    ? "Tablet"
    : /Mobi|iPhone|iPod/.test(ua)
      ? "Mobile"
      : "Desktop";

  return {
    userAgent: ua || null,
    browser,
    os: parseOs(ua),
    deviceType,
    ipAddress: clientIp(req),
  };
}
