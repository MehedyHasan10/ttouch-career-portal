// Downloads the free DB-IP "IP to City Lite" database (CC BY 4.0) and keeps
// only Bangladeshi IP ranges, each resolved to division / district / upazila
// with the boundaries in data/bd-admin.json. Writes data/geoip-bd.json.
//
//   npm run geoip:update            (current month, falling back to last month)
//   npm run geoip:update -- 2026-11 (a specific release)
//
// DB-IP publishes a new release every month; run this monthly.
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { Readable } from "node:stream";
import { createGunzip } from "node:zlib";
import { fileURLToPath } from "node:url";
import { ipToBigInt } from "../src/core/geoip.js";

const DATA_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../data");

type Geometry = { type: "Polygon" | "MultiPolygon"; coordinates: number[][][] | number[][][][] };
type Area = { name: string; division: string; district?: string; geometry: Geometry };
type Admin = { districts: Area[]; upazilas: (Area & { district: string })[] };

const admin: Admin = JSON.parse(fs.readFileSync(path.join(DATA_DIR, "bd-admin.json"), "utf8"));

const inRing = (pt: number[], ring: number[][]) => {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > pt[1] !== yj > pt[1] && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};
const inPolygon = (pt: number[], rings: number[][][]) => inRing(pt, rings[0]) && !rings.slice(1).some((h) => inRing(pt, h));
const contains = (g: Geometry, pt: number[]) =>
  g.type === "Polygon" ? inPolygon(pt, g.coordinates as number[][][]) : (g.coordinates as number[][][][]).some((p) => inPolygon(pt, p));

// Distance to the nearest vertex, for points just outside every shape (coast, rivers).
const nearest = <T extends Area>(areas: T[], pt: number[]) => {
  let best: T | null = null;
  let bestDistance = Infinity;
  for (const area of areas) {
    const polygons = area.geometry.type === "Polygon" ? [area.geometry.coordinates as number[][][]] : (area.geometry.coordinates as number[][][][]);
    for (const polygon of polygons)
      for (const [x, y] of polygon[0]) {
        const d = (x - pt[0]) ** 2 + (y - pt[1]) ** 2;
        if (d < bestDistance) {
          bestDistance = d;
          best = area;
        }
      }
  }
  // About 0.3° (~30 km): further than that isn't a Bangladeshi location.
  return bestDistance < 0.09 ? best : null;
};

function locate(lat: number, lon: number) {
  const pt = [lon, lat];
  const district = admin.districts.find((d) => contains(d.geometry, pt)) ?? nearest(admin.districts, pt);
  if (!district) return null;
  const upazilas = admin.upazilas.filter((u) => u.district === district.name);
  const upazila = upazilas.find((u) => contains(u.geometry, pt)) ?? nearest(upazilas, pt);
  return { division: district.division, district: district.name, upazila: upazila?.name ?? null };
}

function monthsToTry() {
  const requested = process.argv[2];
  if (requested) return [requested];
  const now = new Date();
  const fmt = (d: Date) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  const previous = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  return [fmt(now), fmt(previous)];
}

async function download() {
  for (const month of monthsToTry()) {
    const url = `https://download.db-ip.com/free/dbip-city-lite-${month}.csv.gz`;
    const response = await fetch(url);
    if (response.ok && response.body) {
      console.log(`Downloading ${url}`);
      return { month, body: Readable.fromWeb(response.body as never) };
    }
    console.log(`Not available: ${url} (${response.status})`);
  }
  throw new Error("No DB-IP release could be downloaded");
}

const { month, body } = await download();
const lines = readline.createInterface({ input: body.pipe(createGunzip()), crlfDelay: Infinity });

// Rows: ip_start, ip_end, continent, country, stateprov, city, latitude, longitude
const parse = (line: string) => {
  const out: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      out.push(field);
      field = "";
    } else field += c;
  }
  out.push(field);
  return out;
};

const locations: { city: string; region: string; division: string; district: string; upazila: string | null }[] = [];
const locationIndex = new Map<string, number>();
const v4: [number, number, number][] = [];
const v6: [string, string, number][] = [];
let rows = 0;
let unresolved = 0;

for await (const line of lines) {
  rows++;
  const [start, end, , country, region, city, lat, lon] = parse(line);
  if (country !== "BD") continue;
  const key = `${lat},${lon},${city}`;
  let index = locationIndex.get(key);
  if (index === undefined) {
    const place = locate(Number(lat), Number(lon));
    if (!place) {
      unresolved++;
      continue;
    }
    index = locations.push({ city, region, ...place }) - 1;
    locationIndex.set(key, index);
  }
  if (start.includes(":")) v6.push([ipToBigInt(start)!.toString(16).padStart(32, "0"), ipToBigInt(end)!.toString(16).padStart(32, "0"), index]);
  else v4.push([Number(ipToBigInt(start)), Number(ipToBigInt(end)), index]);
}

v4.sort((a, b) => a[0] - b[0]);
v6.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));

const output = {
  source: `DB-IP IP to City Lite ${month}`,
  attribution: "IP geolocation by DB-IP (https://db-ip.com), CC BY 4.0.",
  generatedAt: new Date().toISOString(),
  locations,
  v4,
  v6,
};
fs.writeFileSync(path.join(DATA_DIR, "geoip-bd.json"), JSON.stringify(output));
console.log(
  `Scanned ${rows.toLocaleString()} rows: ${v4.length} IPv4 + ${v6.length} IPv6 Bangladeshi ranges, ` +
    `${locations.length} places, ${unresolved} unresolved. Wrote data/geoip-bd.json ` +
    `(${Math.round(fs.statSync(path.join(DATA_DIR, "geoip-bd.json")).size / 1024)} KB).`,
);
