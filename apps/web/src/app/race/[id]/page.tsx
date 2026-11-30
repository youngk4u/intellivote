import Link from "next/link";
import { api } from "@/lib/api";
import { CampaignPlacement } from "@/components/CampaignPlacement";
import { CandidateCard } from "@/components/CandidateCard";
import { CandidateAvatar } from "@/components/CandidateAvatar";
import { Icon } from "@/components/Icon";

export const dynamic = "force-dynamic";

export default async function RacePage({ params }: { params: { id: string } }) {
  // Defensive: Next.js sometimes leaves URL-encoded characters in dynamic
  // params (especially when the id contains colons). Decode here so the
  // api-client's encodeURIComponent doesn't double-encode them.
  const id = decodeURIComponent(params.id);
  let race: Awaited<ReturnType<typeof api.getRace>> | null = null;
  try {
    race = await api.getRace(id);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return (
      <div className="ivCard p-4 text-sm">
        <div className="font-semibold text-bad">Race not found</div>
        <div className="mt-1 text-muted">Looked for id <code>{id}</code></div>
        <div className="mt-1 text-xs text-muted">{msg}</div>
      </div>
    );
  }
  if (!race) {
    return <p className="ivCard p-4">Race not found.</p>;
  }

  const candidates = race.candidates;
  const running = candidates.filter((c) => c.declared !== false);
  const officeholders = candidates.filter((c) => c.declared === false && c.incumbent);
  const incumbents = candidates.filter((c) => c.incumbent);

  return (
    <div className="space-y-5">
      <div>
        <Link href="/app" className="inline-flex items-center gap-1 text-sm text-muted hover:text-ink">
          <Icon name="chevron-left" size={16} /> Back
        </Link>
        <div className="mt-2 flex items-baseline justify-between gap-3">
          <div>
            <div className="text-[11px] uppercase tracking-wide text-muted">{race.election.name}</div>
            <h1 className="mt-0.5 text-2xl font-semibold">
              {race.office}{race.district ? ` — ${race.district}` : ""}
            </h1>
          </div>
          {running.length > 1 && (
            <div className="flex flex-col gap-1">
              <Link href={`/race/${race.id}/recommendations`} className="ivBtnPrimary">
                <Icon name="sparkles" size={16} /> My matches
              </Link>
              <Link href={`/race/${race.id}/compare`} className="text-center text-xs text-accent hover:underline">
                Compare side-by-side
              </Link>
            </div>
          )}
        </div>
      </div>

      {race.id.startsWith("fec:") && <p className="ivCard p-4 text-sm">These individuals filed federal campaign paperwork for this cycle. <a className="text-accent underline" href="https://www.usa.gov/state-election-office">Confirm the certified ballot with your election office.</a></p>}

      {/* Currently held by — own card, impossible to miss */}
      {incumbents.length > 0 && (
        <section className="ivCard p-4">
          <div className="text-[11px] uppercase tracking-wide text-muted">Currently held by</div>
          <ul className="mt-2 space-y-2">
            {incumbents.map((c) => (
              <li key={c.id} className="flex items-center gap-3">
                <CandidateAvatar
                  fullName={c.fullName}
                  photoUrl={c.photoUrl}
                  className="h-10 w-10 rounded-full border bg-page"
                />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-semibold">{c.fullName}</div>
                  <div className="text-xs text-muted">
                    <span className="ivPillMuted mr-1">{c.party.toLowerCase()}</span>
                    {c.declared
                      ? <span className="text-amber-700">running for re-election</span>
                      : <span>status as candidate: unknown</span>}
                  </div>
                </div>
                <Link href={`/candidate/${encodeURIComponent(c.id)}`} className="text-xs font-medium text-accent hover:underline">View →</Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Running in this race — primary list */}
      <section>
        <div className="mb-2 flex items-baseline justify-between">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-ink">
            {race.id.startsWith("fec:") ? "Campaign filings" : "Candidates in this election"}
          </h2>
          <span className="text-xs text-muted">{running.length}</span>
        </div>
        {running.length === 0 ? (
          <div className="ivCard p-4 text-sm text-muted">
            No candidates have declared for this race yet.
            {officeholders.length > 0 && (
              <span> The current officeholder is shown below.</span>
            )}
          </div>
        ) : (
          <ul className="space-y-3">
            {running.map((c) => (
              <li key={c.id}>
                <CandidateCard
                  id={c.id}
                  fullName={c.fullName}
                  party={c.party}
                  photoUrl={c.photoUrl}
                  currentTitle={c.currentTitle ?? null}
                />
                {c.incumbent && (
                  <div className="mt-1 ml-2 inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-700">
                    <Icon name="bolt" size={12} /> Running for re-election
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {race.adSlots[0] && <CampaignPlacement key={race.adSlots[0].id} slotId={race.adSlots[0].id} />}

      {/* Currently in office — only show if separate from running list */}
      {officeholders.length > 0 && (
        <section>
          <div className="mb-2 flex items-baseline justify-between">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">
              Currently in office
            </h2>
            <span className="text-xs text-muted">{officeholders.length}</span>
          </div>
          <p className="mb-2 text-xs text-muted">
            We don&apos;t have filing data showing whether they&apos;re running again.
          </p>
          <ul className="space-y-3">
            {officeholders.map((c) => (
              <li key={c.id}>
                <CandidateCard
                  id={c.id}
                  fullName={c.fullName}
                  party={c.party}
                  photoUrl={c.photoUrl}
                  currentTitle={c.currentTitle ?? null}
                />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
