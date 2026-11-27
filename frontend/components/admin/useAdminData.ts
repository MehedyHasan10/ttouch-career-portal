"use client";
import { useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";
import { request } from "@/lib/api";
import type { Item } from "./ui";

export type DataKey =
  | "departments"
  | "jobs"
  | "applications"
  | "pool"
  | "exams"
  | "team"
  | "attempts";
const endpoints: Record<DataKey, string> = {
  departments: "/departments",
  jobs: "/jobs?all=true",
  applications: "/admin/applications",
  pool: "/admin/talent-pool",
  exams: "/admin/exams",
  team: "/team",
  attempts: "/admin/attempts",
};
export function useAdminData(keys: DataKey[]) {
  const [data, setData] = useState<Partial<Record<DataKey, Item[]>>>({});
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<Item | null>(null);
  const keySignature = keys.join(",");
  const refresh = useCallback(async () => {
    const requested = keySignature.split(",").filter(Boolean) as DataKey[];
    const results = await Promise.all(
      requested.map(
        async (key) => [key, await request<Item[]>(endpoints[key])] as const,
      ),
    );
    setData((previous) => ({ ...previous, ...Object.fromEntries(results) }));
  }, [keySignature]);
  useEffect(() => {
    let mounted = true;
    request<{ user: Item }>("/auth/me")
      .then(async (response) => {
        if (!mounted) return;
        setUser(response.user);
        if (["ADMIN", "HR", "REVIEWER"].includes(response.user?.role))
          await refresh();
      })
      .catch((error) => {
        if (mounted) toast.error(error.message || "Authentication failed");
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [refresh]);
  return { data, user, loading, refresh };
}
