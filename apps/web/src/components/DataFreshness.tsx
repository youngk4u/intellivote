import { api } from "@/lib/api";
import { Icon } from "./Icon";

/**
 * Tiny "data last updated X ago" indicator. Tells the user the ballot
 * data is cached and refreshes on a schedule — nothing is being pulled
 * live from external APIs when they load the page.
 */
function ago(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime();
  if (ms < 60_000) return "moments ago";
  if (ms < 3_600_000) return `${Math.round(ms / 60_000)} min ago`;
  if (ms < 86_400_000) return `${Math.round(ms / 3_600_000)}h ago`;
  return `${Math.round(ms / 86_400_000)}d ago`;
}

export async function DataFreshness({ jurisdiction }: { jurisdiction: string | undefined }) {
  // Pull only when we have a jurisdiction the user cares about.
  const state = jurisdiction?.match(/state:([a-z]{2})/i)?.[1]?.toUpperCase();
  if (!state) return null;
  let rows: Awaited<ReturnType<typeof api.getSyncStatus>> = [];
  try { rows = await api.getSyncStatus(state); } catch { return null; }
  if (rows.length === 0) return null;

  return (
    <div className="rounded-2xl bg-page p-3 text-xs text-muted">
      <div className="flex items-center gap-1.5 font-medium text-ink">
        <Icon name="info" size={14} /> Ballot data cached locally
      </div>
      <p className="mt-1">
        Candidates and races are pulled from official sources on a schedule, not on every page load.
      </p>
      <ul className="mt-1.5 space-y-0.5">
        {rows.map((r) => (
          <li key={`${r.source}-${r.jurisdiction}`}>
            <span className="font-medium text-ink">{r.source}</span>
            {" · "}
            {r.ok ? `${r.raceCount} races, ${r.candidateCount} candidates` : "errored"}
            {" · last synced "}{ago(r.finishedAt)}
          </li>
        ))}
      </ul>
    </div>
  );
}
