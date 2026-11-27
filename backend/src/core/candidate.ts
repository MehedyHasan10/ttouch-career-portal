import type { PrismaClient } from "@prisma/client";
import { z } from "zod";

// The browser compresses profile photos to ~60-70 KB WebP before encoding,
// so ~200 KB of Base64 leaves headroom while still rejecting raw uploads.
const MAX_PHOTO_BASE64_LENGTH = 200_000;

const PHOTO_PATTERN = /^data:image\/(webp|jpeg);base64,([A-Za-z0-9+/]+={0,2})$/;

function hasImageSignature(type: string, base64: string) {
  const head = Buffer.from(base64.slice(0, 24), "base64");
  if (type === "webp")
    return (
      head.subarray(0, 4).toString("ascii") === "RIFF" &&
      head.subarray(8, 12).toString("ascii") === "WEBP"
    );
  return head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
}

export const profilePhoto = z
  .string({ required_error: "Profile photo is required" })
  .max(MAX_PHOTO_BASE64_LENGTH, "Profile photo is too large")
  .refine((value) => {
    const match = PHOTO_PATTERN.exec(value);
    return Boolean(match && hasImageSignature(match[1], match[2]));
  }, "Profile photo must be a WebP or JPEG image");

const currentYear = () => new Date().getFullYear();

export const skillList = z
  .array(z.string().trim().min(1).max(50))
  .min(1, "Add at least one skill")
  .max(30, "Add at most 30 skills")
  .transform((skills) => {
    const seen = new Set<string>();
    return skills.filter((skill) => {
      const key = skill.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  });

export const lastDegree = z.string().trim().min(2).max(120);

export const passingYear = z
  .number()
  .int()
  .min(1950)
  .refine((year) => year <= currentYear() + 6, "Invalid passing year");

export const phone = z
  .string()
  .trim()
  .regex(/^\+?[0-9\s\-()]{7,20}$/, "Enter a valid phone number");

export const MAX_CVS_PER_CANDIDATE = 3;

type Tx = Pick<PrismaClient, "talentPoolMember">;

/**
 * Adds the candidate to the talent pool (once — userId is unique) or marks
 * their record as re-synced. The pool reads profile and CVs live from the
 * candidate, so this only needs to exist and carry a fresh timestamp.
 */
export function syncTalentPool(tx: Tx, userId: string) {
  return tx.talentPoolMember.upsert({
    where: { userId },
    create: { userId },
    update: { syncedAt: new Date() },
  });
}

/** Refreshes the pool timestamp only if the candidate is already a member. */
export function touchTalentPool(tx: Tx, userId: string) {
  return tx.talentPoolMember.updateMany({
    where: { userId },
    data: { syncedAt: new Date() },
  });
}
