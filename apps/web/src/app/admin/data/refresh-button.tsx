"use client";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Icon } from "@/components/Icon";

export function RefreshButton() {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => start(() => router.refresh())}
      className="ivBtnPrimary shrink-0 disabled:opacity-50"
    >
      <Icon name="sparkles" size={16} /> {pending ? "Refreshing…" : "Refresh data"}
    </button>
  );
}
