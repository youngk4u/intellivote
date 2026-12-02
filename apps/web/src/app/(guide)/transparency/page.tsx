import { Icon } from "@/components/Icon";

export const dynamic = "force-dynamic";

interface AdReport {
  slotId: string;
  race: { id: string; office: string };
  windowDays: number;
  totalImpressions: number;
  perCandidate: { id: string; name: string; active: boolean; impressions: number; share: number }[];
}

export default async function TransparencyPage() {
  const apiBase = process.env.IV_API_INTERNAL_URL ?? process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:4000";
  let report: AdReport[] = [];
  let error: string | null = null;
  try {
    const res = await fetch(`${apiBase}/transparency/ads`, { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    report = (await res.json()) as AdReport[];
  } catch (e) {
    error = e instanceof Error ? e.message : "unknown";
  }

  return (
    <div className="space-y-5">
      <header className="ivCard p-5">
        <span className="grid h-12 w-12 place-items-center rounded-2xl bg-accentSoft text-accent">
          <Icon name="shield" size={22} />
        </span>
        <h1 className="mt-3 text-xl font-semibold">Trust dashboard</h1>
        <p className="mt-1 text-sm text-muted">
          Each slot serves an active campaign with the fewest deliveries in the previous 24 hours. The seven-day totals below count sponsored messages returned to a browser. A campaign may join or leave during that period.
        </p>
      </header>

      {error ? (
        <div className="ivCard p-4 text-sm text-amber-700">Could not load report: {error}</div>
      ) : report.length === 0 ? (
        <div className="ivCard p-4 text-sm text-muted">No active ad slots yet.</div>
      ) : (
        report.map((r) => (
          <div key={r.slotId} className="ivCard p-4">
            <div className="flex items-baseline justify-between">
              <div className="font-semibold">{r.race.office}</div>
              <div className="text-xs text-muted">{r.totalImpressions} deliveries / {r.windowDays} days</div>
            </div>
            <ul className="mt-3 space-y-2.5">
              {r.perCandidate.map((c) => (
                <li key={c.id}>
                  <div className="mb-1 flex justify-between text-sm">
                    <span>{c.name}<small className="ml-2 text-muted">{c.active ? "Participating" : "No active message"}</small></span>
                    <span className="font-medium">{c.impressions} ({(c.share * 100).toFixed(1)}%)</span>
                  </div>
                  <div className="h-2 rounded-full bg-page">
                    <div className="h-2 rounded-full bg-accent" style={{ width: `${Math.min(100, c.share * 100)}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ))
      )}
    </div>
  );
}
