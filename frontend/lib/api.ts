export const API = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5005";
export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    // Machine-readable reason from the API, e.g. EXAM_ENDED.
    public code?: string,
  ) {
    super(message);
  }
}

// Codes the API returns when a session was ended elsewhere (a sign-in on
// another device, or the account being suspended).
const SESSION_ENDED_CODES = ["SESSION_REPLACED", "ACCOUNT_SUSPENDED"];

export const LOGIN_NOTICE_KEY = "ttouch_login_notice";

function redirectToLogin(message: string) {
  if (typeof window === "undefined" || window.location.pathname.startsWith("/login")) return;
  try {
    sessionStorage.setItem(LOGIN_NOTICE_KEY, message);
  } catch {
    // The login page simply won't explain why.
  }
  window.location.href = "/login";
}

export async function request<T = any>(
  endpoint: string,
  options: RequestInit = {},
): Promise<T> {
  const isForm = options.body instanceof FormData;
  const response = await fetch(`${API}/api${endpoint}`, {
    ...options,
    credentials: "include",
    headers: {
      ...(isForm ? {} : { "Content-Type": "application/json" }),
      ...options.headers,
    },
    cache: "no-store",
  });
  const contentType = response.headers.get("content-type") || "";
  const data = contentType.includes("application/json")
    ? await response
        .json()
        .catch(() => ({ message: "Invalid JSON response from server" }))
    : {
        message: `Unexpected server response (HTTP ${response.status}). Check the backend API URL and logs.`,
      };
  if (!response.ok) {
    if (SESSION_ENDED_CODES.includes(data?.code)) redirectToLogin(data.message);
    throw new ApiError(
      data?.message || `Request failed (HTTP ${response.status})`,
      response.status,
      typeof data?.code === "string" ? data.code : undefined,
    );
  }
  if (!contentType.includes("application/json")) {
    throw new Error(data.message);
  }
  return data as T;
}
export const post = <T = any>(url: string, body: any) =>
  request<T>(url, { method: "POST", body: JSON.stringify(body) });
export const patch = <T = any>(url: string, body: any) =>
  request<T>(url, { method: "PATCH", body: JSON.stringify(body) });

/**
 * Resolves an image source from the API: photo links ("/api/...") point at the
 * API server; data URLs and absolute URLs are returned unchanged.
 */
export const mediaUrl = (src: string) => (src.startsWith("/api/") ? `${API}${src}` : src);
