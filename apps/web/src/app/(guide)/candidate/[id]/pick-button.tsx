"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/Icon";
import { clientApi as api } from "@/lib/client-api";

/**
 * Toggle: pick this candidate for the race. Behavior:
 *  - If no pick exists for the race → POST creates one.
 *  - If THIS candidate is already picked → DELETE unpicks.
 *  - If a DIFFERENT candidate is picked → POST overrides (upsert on the API).
 */
export function PickButton({ raceId, candidateId }: { raceId: string; candidateId: string }) {
  const router = useRouter();
  const [status, setStatus] = useState<"loading" | "picked" | "other" | "none" | "guest">("loading");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api.getBallot()
      .then((picks) => {
        if (cancelled) return;
        const here = picks.find((p) => p.raceId === raceId);
        if (!here) setStatus("none");
        else if (here.candidateId === candidateId) setStatus("picked");
        else setStatus("other");
      })
      .catch(() => !cancelled && setStatus("guest"));
    return () => { cancelled = true; };
  }, [raceId, candidateId]);

  async function toggle() {
    setBusy(true); setMsg(null);
    try {
      if (status === "picked") {
        await api.unpickRace(raceId);
        setStatus("none");
        setMsg("Removed from your ballot.");
      } else {
        await api.pickCandidate(raceId, candidateId);
        setStatus("picked");
        setMsg("Saved to your ballot.");
      }
      router.refresh();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Failed.");
    } finally { setBusy(false); }
  }

  if (status === "guest") {
    return (
      <div className="ivPillMuted">
        Sign in to save picks to your ballot
      </div>
    );
  }

  const label =
    status === "loading" ? "…" :
    status === "picked"  ? "On your ballot" :
    status === "other"   ? "Replace your pick" :
                           "Add to ballot";
  const klass =
    status === "picked"
      ? "ivBtn bg-good text-white shadow-pop"
      : status === "other"
        ? "ivBtn bg-amber-100 text-amber-700 border border-amber-200"
        : "ivBtnPrimary";

  return (
    <div className="flex items-center gap-2">
      <button onClick={toggle} disabled={busy || status === "loading"} className={`${klass} disabled:opacity-50`}>
        <Icon name={status === "picked" ? "checklist" : "checklist"} size={16} />
        {busy ? "…" : label}
      </button>
      {msg && <span className="text-xs text-muted">{msg}</span>}
    </div>
  );
}
