import Link from "next/link";
import { api } from "@/lib/api";
import { Icon } from "@/components/Icon";
import { RefreshButton } from "./refresh-button";

export const dynamic = "force-dynamic";

export default async function DataAdminPage() {
  const summary = await api.getAdminDataSummary().catch((e) => ({ error: e instanceof Error ? e.message : String(e) } as const));
  if ("error" in summary) {
    return <div className="ivCard p-4 text-sm text-bad">Could not load admin summary: {summary.error}</div>;
  }

  const fmt = (iso: string) => new Date(iso).toLocaleString();
  const fmtAge = (iso: string) => {
    const minutes = (Date.now() - new Date(iso).getTime()) / 60_000;
    if (minutes < 1) return "just now";
    if (minutes < 60) return `${Math.round(minutes)}m ago`;
    const hours = minutes / 60;
    if (hours < 48) return `${Math.round(hours)}h ago`;
    return `${Math.round(hours / 24)}d ago`;
  };

  return (
    <div className="space-y-5">
      <header className="ivCard p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="grid h-10 w-10 place-items-center rounded-2xl bg-accentSoft text-accent">
              <Icon name="shield" size={18} />
            </span>
            <h1 className="mt-3 text-xl font-semibold">Data dashboard</h1>
            <p className="mt-1 text-sm text-muted">
              What&apos;s actually in the database, sourced from where, and how stale.
              Use the refresh button after running a sync to bust the Router Cache.
            </p>
          </div>
          <RefreshButton />
        </div>
      </header>

      {/* Totals */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Races" value={summary.totals.races} />
        <Stat label="Candidates" value={summary.totals.candidates} />
        <Stat label="With bio" value={summary.totals.candidatesWithBio} />
        <Stat label="With stances" value={summary.totals.candidatesWithStances} />
      </section>

      {/* Last sync per source */}
      <section className="space-y-2">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">Last sync per source</h2>
        <div className="ivCard overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-page text-left text-[11px] uppercase tracking-wide text-muted">
                <th className="px-3 py-2">Source</th>
                <th className="px-3 py-2">When</th>
                <th className="px-3 py-2 text-right">Races</th>
                <th className="px-3 py-2 text-right">Candidates</th>
                <th className="px-3 py-2">Errors</th>
              </tr>
            </thead>
            <tbody>
              {summary.lastSyncs.length === 0 ? (
                <tr><td colSpan={5} className="px-3 py-4 text-center text-muted">No sync runs logged.</td></tr>
              ) : summary.lastSyncs.map((s) => (
                <tr key={s.source} className="border-t border-border">
                  <td className="px-3 py-2 font-mono text-xs">{s.source}</td>
                  <td className="px-3 py-2">
                    <span title={fmt(s.finishedAt)}>{fmtAge(s.finishedAt)}</span>
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{s.raceCount}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{s.candidateCount}</td>
                  <td className="px-3 py-2 text-xs text-amber-700">{s.errors ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Per-source data coverage */}
      <section className="space-y-2">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">Per-source coverage</h2>
        <div className="ivCard overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-page text-left text-[11px] uppercase tracking-wide text-muted">
                <th className="px-3 py-2">Source</th>
                <th className="px-3 py-2 text-right">Races</th>
                <th className="px-3 py-2 text-right">Candidates</th>
                <th className="px-3 py-2 text-right">Bio</th>
                <th className="px-3 py-2 text-right">Photo</th>
                <th className="px-3 py-2 text-right">Site</th>
                <th className="px-3 py-2 text-right">Stances</th>
              </tr>
            </thead>
            <tbody>
              {summary.sources.map((s) => (
                <tr key={s.source} className="border-t border-border">
                  <td className="px-3 py-2 font-mono text-xs">{s.source}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{s.races}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{s.candidates}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{s.withBio}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{s.withPhoto}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{s.withCampaignUrl}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{s.withStances}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Per-office: which races have no declared candidates */}
      <section className="space-y-2">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">Per-office: which districts have data</h2>
        <p className="text-xs text-muted">
          &quot;Empty&quot; means the race exists but no candidate has <code>declared=true</code> —
          parsing probably missed them. Open the race to verify.
        </p>
        <div className="ivCard overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-page text-left text-[11px] uppercase tracking-wide text-muted">
                <th className="px-3 py-2">Office</th>
                <th className="px-3 py-2 text-right">Races</th>
                <th className="px-3 py-2 text-right">Have declared candidates</th>
                <th className="px-3 py-2 text-right">Empty</th>
              </tr>
            </thead>
            <tbody>
              {summary.offices.map((o) => {
                const empty = o.races - o.declaredAny;
                const badness = empty / Math.max(o.races, 1);
                return (
                  <tr key={o.office} className="border-t border-border">
                    <td className="px-3 py-2">{o.office}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{o.races}</td>
                    <td className="px-3 py-2 text-right tabular-nums text-good">{o.declaredAny}</td>
                    <td className={"px-3 py-2 text-right tabular-nums " + (badness > 0.3 ? "text-bad font-semibold" : badness > 0 ? "text-amber-700" : "text-muted")}>
                      {empty}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <p className="text-center text-xs text-muted">
        <Link href="/app" className="text-accent hover:underline">← Back to app</Link>
      </p>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="ivCard p-4 text-center">
      <div className="text-2xl font-bold tabular-nums">{value.toLocaleString()}</div>
      <div className="text-[11px] uppercase tracking-wide text-muted">{label}</div>
    </div>
  );
}
