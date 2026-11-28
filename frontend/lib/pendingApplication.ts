// Holds an application a guest filled in before signing in, so it can be
// restored and submitted after login/registration. IndexedDB is used because
// it can store the CV File itself (sessionStorage only holds strings).
// Data never leaves this browser until the candidate is authenticated, and
// the server attributes the application to the session user, not to anything
// stored here.

/** Pending-draft key used for talent pool submissions instead of a job id. */
export const TALENT_POOL_DRAFT = "talent-pool";

export type PendingApplication = {
  /** Job id, or TALENT_POOL_DRAFT. */
  jobId: string;
  name: string;
  email: string;
  phone: string;
  skills: string[];
  lastDegree: string;
  passingYear: string;
  coverLetter: string;
  shiftId?: string;
  departmentId?: string;
  cv: File | null;
  savedAt: number;
};

const DB_NAME = "ttouch-careers";
const STORE = "pending-application";
const KEY = "current";
const TTL_MS = 24 * 60 * 60 * 1000;
const FALLBACK_KEY = "ttouch:pending-application";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") return reject(new Error("IndexedDB unavailable"));
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>) {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const req = fn(db.transaction(STORE, mode).objectStore(STORE));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}

/** Returns false when the CV file could not be persisted (fields still are). */
export async function savePendingApplication(
  data: Omit<PendingApplication, "savedAt">,
): Promise<boolean> {
  const record: PendingApplication = { ...data, savedAt: Date.now() };
  try {
    await run("readwrite", (s) => s.put(record, KEY));
    return true;
  } catch {
    // e.g. private browsing modes that block IndexedDB: keep the text fields.
    sessionStorage.setItem(FALLBACK_KEY, JSON.stringify({ ...record, cv: null }));
    return !data.cv;
  }
}

export async function loadPendingApplication(jobId?: string) {
  let record: PendingApplication | undefined;
  try {
    record = await run<PendingApplication | undefined>("readonly", (s) => s.get(KEY));
  } catch {
    // fall back below
  }
  if (!record) {
    try {
      const raw = sessionStorage.getItem(FALLBACK_KEY);
      if (raw) record = JSON.parse(raw);
    } catch {
      // ignore corrupt data
    }
  }
  if (!record) return null;
  if (Date.now() - record.savedAt > TTL_MS) {
    await clearPendingApplication();
    return null;
  }
  if (jobId && record.jobId !== jobId) return null;
  return record;
}

export async function clearPendingApplication() {
  try {
    sessionStorage.removeItem(FALLBACK_KEY);
  } catch {
    // ignore
  }
  try {
    await run("readwrite", (s) => s.delete(KEY));
  } catch {
    // ignore
  }
}

/** Only same-origin relative paths are allowed as post-login destinations. */
export function safeNextPath(next: string | null | undefined) {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.includes("\\"))
    return null;
  return next;
}
