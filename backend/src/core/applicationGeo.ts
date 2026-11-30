import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { db } from "./shared.js";
import { locateIp, type GeoLocation } from "./geoip.js";

// Where applications come from, estimated from IP addresses.

type Area = { name: string; bn?: string; division: string; district?: string };
type AdminAreas = { attribution: string; divisions: { name: string; bn: string }[]; districts: Area[]; upazilas: Area[] };

let areas: AdminAreas | null = null;

/** Bangladesh divisions, districts and upazilas (names only). */
export function adminAreas(): AdminAreas {
  if (!areas) {
    const file = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../data/bd-admin.json");
    const raw = JSON.parse(fs.readFileSync(file, "utf8"));
    const strip = ({ geometry: _geometry, ...rest }: Area & { geometry?: unknown }) => rest;
    areas = { attribution: raw.attribution, divisions: raw.divisions, districts: raw.districts.map(strip), upazilas: raw.upazilas.map(strip) };
  }
  return areas;
}

/** Location columns for an application made from `ip`. */
export function locationFields(ip: string | null) {
  const place = locateIp(ip);
  return {
    ipAddress: ip,
    ...geoColumns(place),
    geoMethod: place ? "APPLICATION_IP" : null,
  };
}

const geoColumns = (place: GeoLocation | null) => ({
  geoDivision: place?.division ?? null,
  geoDistrict: place?.district ?? null,
  geoUpazila: place?.upazila ?? null,
  geoCity: place?.city ?? null,
});

/**
 * (Re)computes locations: from the IP used to apply when there is one,
 * otherwise from the candidate's sign-in closest in time to the application.
 * Applications that can't be placed are marked UNKNOWN so they aren't
 * retried on every start; `all` recomputes everything (after an IP data update).
 */
export async function relocateApplications({ all }: { all: boolean }) {
  const applications = await db.application.findMany({
    where: all ? {} : { geoMethod: null },
    select: { id: true, userId: true, createdAt: true, ipAddress: true },
  });
  if (!applications.length) return { processed: 0, located: 0 };

  const sessions = await db.session.findMany({
    where: { userId: { in: [...new Set(applications.map((a) => a.userId))] }, ipAddress: { not: null } },
    select: { userId: true, ipAddress: true, createdAt: true },
  });

  let located = 0;
  for (const application of applications) {
    let place = locateIp(application.ipAddress);
    let method = place ? "APPLICATION_IP" : null;
    if (!place) {
      const nearby = sessions
        .filter((s) => s.userId === application.userId)
        .sort((a, b) => Math.abs(a.createdAt.getTime() - application.createdAt.getTime()) - Math.abs(b.createdAt.getTime() - application.createdAt.getTime()));
      for (const session of nearby) {
        place = locateIp(session.ipAddress);
        if (place) {
          method = "LOGIN_IP";
          break;
        }
      }
    }
    if (place) located++;
    await db.application.update({
      where: { id: application.id },
      data: { ...geoColumns(place), geoMethod: method ?? "UNKNOWN" },
    });
  }
  return { processed: applications.length, located };
}
