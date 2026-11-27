export const API = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5005";
export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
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
    throw new ApiError(
      data?.message || `Request failed (HTTP ${response.status})`,
      response.status,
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
