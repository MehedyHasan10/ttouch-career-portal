import crypto from "node:crypto";

// AES-256-GCM for secrets kept in the database (the SMTP password). The key
// comes from SETTINGS_ENCRYPTION_KEY, or is derived from JWT_SECRET when that
// isn't set. Changing either makes stored secrets unreadable; they must then
// be entered again.
function key() {
  const source = process.env.SETTINGS_ENCRYPTION_KEY || process.env.JWT_SECRET;
  if (!source) throw new Error("SETTINGS_ENCRYPTION_KEY or JWT_SECRET must be set");
  return crypto.createHash("sha256").update(`ttouch-settings:${source}`).digest();
}

/** Returns "v1:<iv>:<tag>:<ciphertext>" (base64url parts). */
export function encryptSecret(plain: string) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key(), iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return ["v1", iv, cipher.getAuthTag(), data].map((p) => (typeof p === "string" ? p : p.toString("base64url"))).join(":");
}

/** Decrypts a value from encryptSecret; null if missing or unreadable. */
export function decryptSecret(stored: string | null | undefined) {
  if (!stored) return null;
  const [version, iv, tag, data] = stored.split(":");
  if (version !== "v1" || !iv || !tag || !data) return null;
  try {
    const decipher = crypto.createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64url"));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(data, "base64url")), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}
