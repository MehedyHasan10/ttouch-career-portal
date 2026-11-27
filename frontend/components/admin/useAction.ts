"use client";
import toast from "react-hot-toast";
export function useAction(refresh: () => Promise<void>) {
  return async (fn: () => Promise<unknown>, message = "Saved") => {
    try {
      await fn();
      toast.success(message);
      await refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Action failed");
    }
  };
}
