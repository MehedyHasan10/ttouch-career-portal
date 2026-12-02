import { Router, type Request, type Response } from "express";
import type { Prisma } from "@prisma/client";
import ExcelJS from "exceljs";
import { db, auth, roles, wrap, z } from "../core/shared.js";
import { audit } from "../core/audit.js";
import { dateRange, paged, pageParams, queryEnum, querySearch, queryText } from "../core/pagination.js";
import { linkUserPhotos } from "../core/photos.js";
import { geoInfo } from "../core/geoip.js";
import { adminAreas, relocateApplications } from "../core/applicationGeo.js";

const router = Router();

const viewers = [auth, roles("ADMIN", "HR", "REVIEWER")];

const STATUSES = ["APPLIED", "SHORTLISTED", "EXAM_INVITED", "EXAM_COMPLETED", "EXAM_PASSED", "EXAM_FAILED", "INTERVIEW", "REJECTED", "HIRED"] as const;
const METHOD_LABELS: Record<string, string> = {
  APPLICATION_IP: "IP used to apply",
  LOGIN_IP: "Estimated from sign-in IP",
  UNKNOWN: "Unknown",
};

/** Applications matching the heatmap filters (location, department, job, status, dates). */
function filters(req: Request): Prisma.ApplicationWhereInput {
  const division = queryText(req, "division");
  const district = queryText(req, "district");
  const upazila = queryText(req, "upazila");
  const departmentId = queryText(req, "departmentId");
  const jobId = queryText(req, "jobId");
  const status = queryEnum(req, "status", STATUSES);
  const createdAt = dateRange(req);
  return {
    ...(division ? { geoDivision: division } : {}),
    ...(district ? { geoDistrict: district === "UNKNOWN" ? null : district } : {}),
    ...(upazila ? { geoUpazila: upazila } : {}),
    ...(departmentId ? { job: { departmentId } } : {}),
    ...(jobId ? { jobId } : {}),
    ...(status ? { status } : {}),
    ...(createdAt ? { createdAt } : {}),
  };
}

async function statistics(where: Prisma.ApplicationWhereInput) {
  const [total, byDivision, byDistrict, byUpazila, byMethod] = await Promise.all([
    db.application.count({ where }),
    db.application.groupBy({ by: ["geoDivision"], where, _count: { _all: true } }),
    db.application.groupBy({ by: ["geoDistrict"], where, _count: { _all: true } }),
    db.application.groupBy({ by: ["geoUpazila", "geoDistrict"], where: { ...where, geoUpazila: { not: null } }, _count: { _all: true } }),
    db.application.groupBy({ by: ["geoMethod"], where, _count: { _all: true } }),
  ]);
  const areas = adminAreas();
  const count = <T extends Record<string, unknown>>(rows: (T & { _count: { _all: number } })[], key: keyof T, value: string) =>
    rows.find((r) => r[key] === value)?._count._all ?? 0;

  const districts = areas.districts
    .map((d) => ({ name: d.name, bn: d.bn, division: d.division, count: count(byDistrict, "geoDistrict", d.name) }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  const unknown = count(byDistrict, "geoDistrict", null as unknown as string);
  const located = total - unknown;

  return {
    total,
    located,
    unknown,
    methods: Object.fromEntries(byMethod.map((m) => [m.geoMethod ?? "PENDING", m._count._all])),
    divisions: areas.divisions
      .map((d) => ({ name: d.name, bn: d.bn, count: count(byDivision, "geoDivision", d.name) }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
    districts,
    upazilas: byUpazila
      .map((u) => ({
        name: u.geoUpazila!,
        district: u.geoDistrict!,
        division: areas.districts.find((d) => d.name === u.geoDistrict)?.division ?? "",
        count: u._count._all,
      }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
  };
}

router.get(
  "/api/admin/heatmap",

  ...viewers,

  wrap(async (req, res) => {
    const areas = adminAreas();
    res.json({
      ...(await statistics(filters(req))),
      sources: { boundaries: areas.attribution, geoip: geoInfo() },
    });
  }),
);

// Names for the location filters.
router.get(
  "/api/admin/heatmap/areas",

  ...viewers,

  wrap(async (_req, res) => {
    const { divisions, districts, upazilas } = adminAreas();
    res.json({ divisions, districts, upazilas });
  }),
);

function applicantWhere(req: Request): Prisma.ApplicationWhereInput {
  const search = querySearch(req);
  return {
    AND: [
      filters(req),
      search
        ? {
            OR: [
              { user: { name: { contains: search, mode: "insensitive" } } },
              { user: { email: { contains: search, mode: "insensitive" } } },
              { job: { title: { contains: search, mode: "insensitive" } } },
            ],
          }
        : {},
    ],
  };
}

const applicantSelect = {
  id: true,
  createdAt: true,
  status: true,
  geoDivision: true,
  geoDistrict: true,
  geoUpazila: true,
  geoCity: true,
  geoMethod: true,
  user: { select: { id: true, name: true, email: true, phone: true } },
  job: { select: { title: true, department: { select: { name: true } } } },
} satisfies Prisma.ApplicationSelect;

// Applicants behind the numbers, e.g. after clicking a district.
router.get(
  "/api/admin/heatmap/applicants",

  ...viewers,

  wrap(async (req, res) => {
    const params = pageParams(req);
    const where = applicantWhere(req);
    const [items, total] = await Promise.all([
      db.application.findMany({ where, select: applicantSelect, orderBy: [{ createdAt: "desc" }, { id: "asc" }], skip: params.skip, take: params.take }),
      db.application.count({ where }),
    ]);
    const users = await linkUserPhotos(items.map((a) => a.user));
    res.json(paged(items.map((a, i) => ({ ...a, user: users[i] })), total, params));
  }),
);

const MAX_EXPORT_ROWS = 20_000;

const csvCell = (value: unknown) => {
  const text = value === null || value === undefined ? "" : String(value);
  return /[",\n\r]/.test(text) || /^[=+\-@]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};
// Values starting with = + - @ could run as formulas in Excel; prefix them.
const safe = (value: unknown) => (typeof value === "string" && /^[=+\-@]/.test(value) ? `'${value}` : value);

function sendFile(res: Response, filename: string, type: string, body: Buffer | string) {
  res.setHeader("Content-Type", type);
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  res.setHeader("Cache-Control", "no-store");
  res.send(body);
}

router.get(
  "/api/admin/heatmap/export",

  ...viewers,

  wrap(async (req, res) => {
    const format = queryEnum(req, "format", ["xlsx", "csv"] as const) ?? "xlsx";
    const scope = queryEnum(req, "scope", ["districts", "applicants"] as const) ?? "districts";
    const where = filters(req);
    const stamp = new Date().toISOString().slice(0, 10);

    const stats = await statistics(where);
    const share = (n: number) => (stats.located ? Number(((n / stats.located) * 100).toFixed(1)) : 0);
    const applicants = async () =>
      (await db.application.findMany({ where, select: applicantSelect, orderBy: { createdAt: "desc" }, take: MAX_EXPORT_ROWS })).map((a) => ({
        Applied: a.createdAt.toISOString().slice(0, 10),
        Candidate: a.user.name,
        Email: a.user.email,
        Phone: a.user.phone ?? "",
        Position: a.job.title,
        Department: a.job.department?.name ?? "",
        Status: a.status,
        Division: a.geoDivision ?? "Unknown",
        District: a.geoDistrict ?? "Unknown",
        Upazila: a.geoUpazila ?? "",
        City: a.geoCity ?? "",
        "Location source": METHOD_LABELS[a.geoMethod ?? "UNKNOWN"] ?? a.geoMethod,
      }));
    const districtRows = stats.districts.map((d, i) => ({
      Rank: d.count ? i + 1 : "",
      District: d.name,
      "District (Bangla)": d.bn ?? "",
      Division: d.division,
      Applications: d.count,
      "Share of located (%)": share(d.count),
    }));

    if (format === "csv") {
      const rows: Record<string, unknown>[] = scope === "applicants" ? await applicants() : districtRows;
      const headers = Object.keys(rows[0] ?? (scope === "applicants" ? { Applied: "" } : districtRows[0]));
      const csv = [headers.map(csvCell).join(","), ...rows.map((r) => headers.map((h) => csvCell(r[h])).join(","))].join("\r\n");
      await audit(req, "heatmap.exported", { details: { format, scope, rows: rows.length } });
      // BOM so Excel opens Bangla names as UTF-8.
      return sendFile(res, `application-heatmap-${scope}-${stamp}.csv`, "text/csv; charset=utf-8", "﻿" + csv);
    }

    const workbook = new ExcelJS.Workbook();
    workbook.creator = "TTouch Careers";
    workbook.created = new Date();
    const addSheet = (name: string, rows: Record<string, unknown>[], widths: number[] = []) => {
      const sheet = workbook.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }] });
      const headers = Object.keys(rows[0] ?? {});
      sheet.columns = headers.map((h, i) => ({ header: h, key: h, width: widths[i] ?? Math.max(12, h.length + 2) }));
      for (const row of rows) sheet.addRow(Object.fromEntries(Object.entries(row).map(([k, v]) => [k, safe(v)])));
      sheet.getRow(1).font = { bold: true };
      sheet.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEEF2FF" } };
      return sheet;
    };

    const applied = Object.entries(req.query).filter(([k, v]) => !["format", "scope"].includes(k) && v);
    addSheet(
      "Summary",
      [
        { Item: "Generated", Value: new Date().toLocaleString("en-GB") },
        { Item: "Filters", Value: applied.length ? applied.map(([k, v]) => `${k}=${v}`).join("; ") : "None" },
        { Item: "Applications", Value: stats.total },
        { Item: "With a location", Value: stats.located },
        { Item: "Unknown location", Value: stats.unknown },
        { Item: "Districts with applicants", Value: `${stats.districts.filter((d) => d.count).length} of 64` },
        { Item: "Note", Value: "Locations are estimated from IP addresses and are approximate (mobile networks often appear as Dhaka)." },
        { Item: "Sources", Value: `${adminAreas().attribution} ${geoInfo()?.attribution ?? ""}`.trim() },
      ],
      [26, 100],
    );
    addSheet("Divisions", stats.divisions.map((d, i) => ({ Rank: d.count ? i + 1 : "", Division: d.name, "Division (Bangla)": d.bn ?? "", Applications: d.count, "Share of located (%)": share(d.count) })));
    addSheet("Districts", districtRows);
    addSheet("Upazilas", stats.upazilas.map((u, i) => ({ Rank: i + 1, Upazila: u.name, District: u.district, Division: u.division, Applications: u.count })));
    const people = await applicants();
    addSheet("Applicants", people.length ? people : [{ Applied: "", Candidate: "No applications match these filters" }], [12, 24, 30, 16, 28, 20, 14, 14, 16, 18, 14, 24]);

    await audit(req, "heatmap.exported", { details: { format, applicants: people.length } });
    const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
    sendFile(res, `application-heatmap-${stamp}.xlsx`, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer);
  }),
);

// Recomputes every application's location, e.g. after `npm run geoip:update`.
router.post(
  "/api/admin/heatmap/relocate",

  auth,

  roles("ADMIN"),

  wrap(async (req, res) => {
    z.object({}).passthrough().parse(req.body ?? {});
    const result = await relocateApplications({ all: true });
    await audit(req, "heatmap.relocated", { details: result });
    res.json(result);
  }),
);

export default router;
