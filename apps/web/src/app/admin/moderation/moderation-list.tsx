"use client";
import { useState } from "react";
import { MediaEmbed } from "@/components/MediaEmbed";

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

export function ModerationList({ items: initial }: { items: PendingItem[] }) {
  const [items, setItems] = useState(initial);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  async function decide(id: string, verdict: "APPROVE" | "REJECT") {
    setBusy(id);
    setMsg(null);
    try {
      const res = await fetch(`/admin/api/moderate/${id}`, {
        method: "POST",
        body: JSON.stringify({ verdict }),
        headers: { "content-type": "application/json" },
      });
      const json = (await res.json()) as { outcome?: string; error?: string };
      if (!res.ok) throw new Error(json.error ?? "decision_failed");
      setMsg(`Recorded — outcome: ${json.outcome}`);
      // Optimistically drop items already finalized.
      if (json.outcome === "APPROVED" || json.outcome === "REJECTED") {
        setItems((xs) => xs.filter((x) => x.id !== id));
      }
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(null);
    }
  }

  if (items.length === 0) {
    return <p className="text-sm text-slate-500">Queue is empty.</p>;
  }

  return (
    <div className="space-y-3">
      {msg && <div className="rounded-md bg-amber-50 p-2 text-xs text-amber-900">{msg}</div>}
      {items.map((it) => (
        <article key={it.id} className="rounded-lg bg-white p-4 shadow-sm">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-xs uppercase tracking-wide text-slate-500">
                {it.side} · re: {it.candidate.fullName} ({it.candidate.party})
              </div>
              <p className="mt-1 text-sm">{it.body}</p>
              {it.mediaUrl && it.mediaKind && (
                <div className="mt-2 max-w-md">
                  <div className="mb-1 text-xs font-medium text-amber-700">Attached media — review before approving</div>
                  <MediaEmbed kind={it.mediaKind} url={it.mediaUrl} compact />
                  <a href={it.mediaUrl} target="_blank" rel="noreferrer" className="text-xs text-slate-500 underline">{it.mediaUrl}</a>
                </div>
              )}
              {it.citations.length > 0 && (
                <div className="mt-1 text-xs text-slate-500">
                  Citations:{" "}
                  {it.citations.map((c, i) => (
                    <a key={c} href={c} className="ml-1 underline" target="_blank" rel="noreferrer">
                      [{i + 1}]
                    </a>
                  ))}
                </div>
              )}
              <div className="mt-2 text-xs text-slate-500">{it.stateHint}</div>
              {it.decisionsSoFar.length > 0 && (
                <ul className="mt-1 text-xs text-slate-500">
                  {it.decisionsSoFar.map((d) => (
                    <li key={d.moderatorId}>
                      {d.lean} moderator → {d.verdict}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="flex flex-col gap-1">
              <button
                onClick={() => decide(it.id, "APPROVE")}
                disabled={busy === it.id}
                className="rounded-md bg-emerald-600 px-3 py-1 text-xs font-medium text-white disabled:opacity-50"
              >
                Approve
              </button>
              <button
                onClick={() => decide(it.id, "REJECT")}
                disabled={busy === it.id}
                className="rounded-md bg-rose-600 px-3 py-1 text-xs font-medium text-white disabled:opacity-50"
              >
                Reject
              </button>
            </div>
          </div>
        </article>
      ))}
    </div>
  );
}
