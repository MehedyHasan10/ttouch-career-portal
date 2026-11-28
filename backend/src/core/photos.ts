import crypto from "node:crypto";
import type { Request, Response } from "express";
import { db } from "./shared.js";

import { userPhotoPath } from "./photoLinks.js";

export { userPhotoPath, teamPhotoPath } from "./photoLinks.js";

// Photos are stored as Base64 data URLs (~50 KB each). Lists return links to
// them instead, so a list of N people isn't N photos of JSON; the browser
// fetches and caches each image separately.

/** Ids among `ids` whose user has a profile photo, without loading the photos. */
export async function usersWithPhotos(ids: string[]) {
  if (!ids.length) return new Set<string>();
  const rows = await db.user.findMany({
    where: { id: { in: [...new Set(ids)] }, imageUrl: { not: null } },
    select: { id: true },
  });
  return new Set(rows.map((r) => r.id));
}

/** Replaces each user's photo with a link to it (or null). */
export async function linkUserPhotos<T extends { id: string }>(users: T[]) {
  const withPhoto = await usersWithPhotos(users.map((u) => u.id));
  return users.map((u) => ({ ...u, imageUrl: withPhoto.has(u.id) ? userPhotoPath(u.id) : null }));
}

const DATA_URL = /^data:(image\/[a-z+.-]+);base64,(.+)$/;

/** Sends a stored data-URL photo as an image, revalidated by ETag. */
export function sendPhoto(req: Request, res: Response, dataUrl: string | null | undefined) {
  const match = dataUrl ? DATA_URL.exec(dataUrl) : null;
  if (!match) return res.status(404).json({ message: "No photo" });

  const etag = `"${crypto.createHash("sha1").update(match[2]).digest("base64url")}"`;

  // Cached by the browser, but re-checked each time so a new photo shows at once.
  res.setHeader("Cache-Control", "private, no-cache");
  res.setHeader("ETag", etag);
  // The admin app may run on another port in development (same site).
  res.setHeader("Cross-Origin-Resource-Policy", "same-site");

  if (req.headers["if-none-match"] === etag) return res.status(304).end();

  res.type(match[1]).send(Buffer.from(match[2], "base64"));
}
