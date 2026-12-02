import { redirect } from "next/navigation";
import { getSessionUser, apiToken } from "@/auth";
import { prisma } from "@iv/db";
import { ModerationList } from "./moderation-list";

export const dynamic = "force-dynamic";

interface PendingItem {
  id: string;
  side: "SUPPORT" | "OPPOSE";
  body: string;
  citations: string[];
  mediaUrl?: string | null;
  mediaKind?: "YOUTUBE" | "VIMEO" | "VIDEO" | "AUDIO" | "IMAGE" | "LINK" | null;
  createdAt: string;
  candidate: { id: string; fullName: string; party: string };
  decisionsSoFar: { moderatorId: string; lean: string; verdict: string; notes?: string | null }[];
  stateHint: string;
}

export default async function ModerationPage() {
  const user = await getSessionUser();
  if (!user) redirect("/auth/signin");
  const mod = await prisma.moderator.findUnique({ where: { userId: user.id } });
  if (!mod || !mod.active) {
    return (
      <div className="rounded-lg bg-white p-6 shadow-sm">
        <h1 className="text-xl font-semibold">Moderator access only</h1>
        <p className="mt-2 text-slate-600">
          Your account is not registered as an active moderator. The moderator pool is curated to
          maintain a balanced bipartisan distribution.
        </p>
      </div>
    );
  }

  const token = await apiToken();
  const apiBase = process.env.IV_API_INTERNAL_URL ?? process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:4000";
  const res = await fetch(`${apiBase}/admin/submissions?status=PENDING`, {
    headers: { authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  const items = (res.ok ? ((await res.json()) as PendingItem[]) : []) as PendingItem[];

  return (
    <div className="space-y-4">
      <header>
        <h1 className="text-2xl font-semibold">Moderation queue</h1>
        <p className="text-sm text-slate-600">
          You are signed in as <strong>{user.email}</strong> ({mod.declaredLean}). To take down a
          submission, two moderators with <em>different</em> declared leans must both REJECT.
          Approving requires a single APPROVE.
        </p>
      </header>
      <ModerationList items={items} />
    </div>
  );
}
