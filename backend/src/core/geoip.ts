import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Offline IP → Bangladesh location lookup from data/geoip-bd.json (built by
// scripts/update-geoip.ts from DB-IP Lite). Nothing is sent to third parties.
// IP location is approximate: mobile networks often route through Dhaka, and
// private or foreign addresses have no location.

export type GeoLocation = {
  division: string;
  district: string;
  upazila: string | null;
  city: string;
};

type GeoData = {
  source: string;
  attribution: string;
  generatedAt: string;
  locations: (GeoLocation & { region: string })[];
  v4: [number, number, number][];
  v6: [string, string, number][];
};

const FILE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../data/geoip-bd.json");

let data: GeoData | null | undefined;

function load() {
  if (data !== undefined) return data;
  try {
    data = JSON.parse(fs.readFileSync(FILE, "utf8")) as GeoData;
  } catch {
    console.warn("[geoip] data/geoip-bd.json missing — run `npm run geoip:update`; locations will be unknown");
    data = null;
  }
  return data;
}

/** The IP as a number (IPv4 within 0..2^32, IPv6 within 0..2^128), or null. */
export function ipToBigInt(raw: string): bigint | null {
  const ip = raw.trim().replace(/^::ffff:(?=\d+\.)/i, "");
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) {
    const parts = ip.split(".").map(Number);
    if (parts.some((p) => p > 255)) return null;
    return parts.reduce((n, p) => n * 256n + BigInt(p), 0n);
  }
  if (!ip.includes(":")) return null;
  const [head, tail = ""] = ip.split("::");
  const left = head ? head.split(":") : [];
  const right = ip.includes("::") ? (tail ? tail.split(":") : []) : [];
  const groups = ip.includes("::") ? [...left, ...Array(8 - left.length - right.length).fill("0"), ...right] : left;
  if (groups.length !== 8 || groups.some((g) => !/^[0-9a-f]{1,4}$/i.test(g))) return null;
  return groups.reduce((n, g) => n * 65536n + BigInt(parseInt(g, 16)), 0n);
}

function search<T extends number | string>(ranges: [T, T, number][], value: T) {
  let lo = 0;
  let hi = ranges.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const [start, end, index] = ranges[mid];
    if (value < start) hi = mid - 1;
    else if (value > end) lo = mid + 1;
    else return index;
  }
  return null;
}

/** Approximate Bangladeshi location of an IP address, or null. */
export function locateIp(ip: string | null | undefined): GeoLocation | null {
  if (!ip) return null;
  const geo = load();
  if (!geo) return null;
  const value = ipToBigInt(ip);
  if (value === null) return null;
  const isV4 = !ip.includes(":") || /^::ffff:\d/i.test(ip);
  const index = isV4 ? search(geo.v4, Number(value)) : search(geo.v6, value.toString(16).padStart(32, "0"));
  if (index === null) return null;
  const { division, district, upazila, city } = geo.locations[index];
  return { division, district, upazila, city };
}

export function geoInfo() {
  const geo = load();
  return geo ? { source: geo.source, attribution: geo.attribution, generatedAt: geo.generatedAt } : null;
}
