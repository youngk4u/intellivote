import Link from "next/link";
import { api } from "@/lib/api";
import { LocationPrompt } from "../location-prompt";
import { DistrictPicker } from "../district-picker";
import { Icon } from "@/components/Icon";
import { HowToVote } from "@/components/HowToVote";
import { DeadlinesCard } from "@/components/DeadlinesCard";
import { DataFreshness } from "@/components/DataFreshness";
import { CandidateAvatar } from "@/components/CandidateAvatar";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  // Who is asking? Includes their jurisdiction OCDID if they set a ZIP.
  // We swallow auth failures (truly unauthenticated → guest) but distinguish
  // those from transient backend failures (5xx, network) so the user can
  // see when the API is misbehaving instead of silently getting a guest UX.
  let me: Awaited<ReturnType<typeof api.getMe>> | null = null;
  let meError: string | null = null;
  try {
    me = await api.getMe();
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    // /me returns 401 for unauthenticated callers — that's expected for a
    // brand-new session before the guest cookie/JWT mints. Anything else is
    // a real error worth surfacing.
    if (!/^API 401/.test(msg)) meError = msg;
  }

  let races: Awaited<ReturnType<typeof api.listRaces>> = [];
  let error = false;
  if (me?.jurisdictionOcdId) {
    try {
      races = await api.listRaces(me.jurisdictionOcdId, {
        cd: me.congressionalDistrict, sldl: me.assemblyDistrict, sldu: me.senateDistrict,
      });
    } catch { error = true; }
  }

  let hasPrefs = false;
  try {
    const prefs = await api.getPreferences();
    hasPrefs = prefs.length > 0;
  } catch { /* guest / no auth */ }

  // Ballot picks: which races has the user already decided?
  let picks: Awaited<ReturnType<typeof api.getBallot>> = [];
  if (hasPrefs) {
    try { picks = await api.getBallot(); } catch { /* none yet */ }
  }
  const decidedRaceIds = new Set(picks.map((p) => p.raceId));
  const pickByRaceId = new Map(picks.map((p) => [p.raceId, p]));

  // Split races for the ballot-first dashboard.
  const undecided = hasPrefs ? races.filter((r) => !decidedRaceIds.has(r.id)) : races;
  const decided = hasPrefs ? races.filter((r) => decidedRaceIds.has(r.id)) : [];

  return (
    <div className="space-y-6">
      <header className="ivMast">
        <p className="ivKicker">United States · Voter guide</p>
        <h1 className="ivTitle">Know who’s on your ballot.</h1>
        <p>Explore the candidates, compare their positions, and see where they stand on the issues you care about.</p>
        <div className="mt-5 flex flex-wrap gap-3">
          <Link href="/directory" className="ivBtnPrimary"><Icon name="search" size={16}/> Browse candidates</Link>
          <Link href="/quiz" className="ivBtnGhost">{hasPrefs ? "Edit my priorities" : "Set my priorities"}</Link>
          <Link href="/sample" className="ivBtn text-accent underline">Try a sample race</Link>
        </div>
      </header>

      <LocationPrompt initialZip={me?.zipCode ?? null} />

      {/* Only show the district picker once a ZIP exists (we have a state
          to scope to). Stays collapsed once all three are set. */}
      {me?.zipCode && (
        <DistrictPicker
          initialCd={me.congressionalDistrict ?? null}
          initialSldl={me.assemblyDistrict ?? null}
          initialSldu={me.senateDistrict ?? null}
        />
      )}

      {meError && <p role="status" className="ivCard p-4 text-sm">Your saved location could not be loaded. You can still browse the candidate directory.</p>}
      {/* Race feed — split into undecided/decided when we have prefs */}
      <section className="space-y-3">
        <div className="flex items-baseline justify-between">
          <h2 className="text-lg font-semibold">
            {me?.zipCode ? `Races near ZIP ${me.zipCode}` : "Local races"}
          </h2>
          <span className="text-xs text-muted">
            {hasPrefs && races.length > 0 ? `${decided.length} of ${races.length} saved` : ""}
          </span>
        </div>

        {/* If district filter is active, show what's being filtered so a
            small feed doesn't feel like missing data. */}
        {(me?.congressionalDistrict || me?.assemblyDistrict || me?.senateDistrict) && (
          <p className="text-xs text-muted">
            <Icon name="map-pin" size={12} className="-mt-0.5 inline" /> Filtered to your
            districts:{" "}
            {[
              me.congressionalDistrict ? `CD-${me.congressionalDistrict}` : null,
              me.assemblyDistrict ? `AD-${me.assemblyDistrict}` : null,
              me.senateDistrict ? `SD-${me.senateDistrict}` : null,
            ].filter(Boolean).join(" · ")}.
            Statewide races still show. <Link href="/admin/data" className="text-accent underline">View data sources</Link>.
          </p>
        )}

        {me?.jurisdictionOcdId && <DataFreshness jurisdiction={me.jurisdictionOcdId} />}

        {error ? (
          <div className="ivCard p-4 text-sm text-amber-700">
            Local race records are temporarily unavailable. <Link href="/directory" className="text-accent underline">Browse the directory</Link>
          </div>
        ) : races.length === 0 ? (
          <div className="ivCard p-5 text-sm text-muted">
            <p>{me?.jurisdictionOcdId ? "We have no upcoming races on file for this location." : "Enter your ZIP to find nearby races. For your exact ballot, confirm your voting district with your election office."}</p>
            <div className="mt-3 flex flex-wrap gap-4 text-accent underline">
              <Link href="/directory?period=past">Explore past elections</Link>
              <a href="https://www.usa.gov/state-election-office">Find your election office ↗</a>
            </div>
          </div>
        ) : (
          <GroupedRaceFeed races={hasPrefs ? undecided : races} hasPrefs={hasPrefs} />
        )}
      </section>

      {/* Decided races — collapsed below */}
      {hasPrefs && decided.length > 0 && (
        <section className="space-y-2">
          <details>
            <summary className="cursor-pointer text-sm font-semibold text-muted hover:text-ink">
              <Icon name="checklist" size={14} className="-mt-0.5 mr-1 inline text-good" />
              Decided ({decided.length})
            </summary>
            <ul className="mt-2 space-y-2">
              {decided.map((r) => {
                const pick = pickByRaceId.get(r.id);
                return (
                  <li key={r.id} className="ivCard p-3">
                    <div className="flex items-center gap-3">
                      {pick && (
                        <CandidateAvatar
                          fullName={pick.candidate.fullName}
                          photoUrl={pick.candidate.photoUrl}
                          className="h-10 w-10 rounded-full border bg-page"
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="text-[11px] uppercase tracking-wide text-muted">
                          {r.election.name}
                        </div>
                        <div className="truncate text-sm font-semibold">
                          {r.office}{r.district ? ` — ${r.district}` : ""}
                        </div>
                        {pick && (
                          <div className="text-[11px] text-good">
                            <Icon name="checklist" size={10} className="-mt-0.5 inline" /> {pick.candidate.fullName}
                          </div>
                        )}
                      </div>
                      <Link href={`/race/${r.id}`} className="text-xs font-medium text-accent">
                        Change
                      </Link>
                    </div>
                  </li>
                );
              })}
            </ul>
          </details>
        </section>
      )}

      <DeadlinesCard initialState={me?.jurisdictionOcdId?.match(/state:([a-z]{2})/i)?.[1]?.toUpperCase()} jurisdiction={me?.jurisdictionOcdId ?? undefined} />
      <HowToVote />
    </div>
  );
}

function RaceRow({ race: r, hasPrefs }: {
  race: Awaited<ReturnType<typeof api.listRaces>>[number];
  hasPrefs: boolean;
}) {
  const running = r.candidates.filter((c) => (c as { declared?: boolean }).declared !== false);
  const avatars = running.length > 0 ? running : r.candidates;
  const officeholderOnly = running.length === 0 && r.candidates.length > 0;
  return (
    <li className="ivCard p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[11px] uppercase tracking-wide text-muted">
            {r.election.name}
          </div>
          <div className="mt-0.5 truncate text-base font-semibold">
            {r.office}{r.district ? ` — ${r.district}` : ""}
          </div>
        </div>
        {hasPrefs && running.length > 1 && (
          <Link href={`/race/${r.id}/recommendations`} className="ivBtn bg-accent text-white text-xs px-3 py-1.5 shadow-pop">
            <Icon name="sparkles" size={14} /> Decide
          </Link>
        )}
        {!hasPrefs && running.length > 1 && (
          <Link href={`/race/${r.id}/recommendations`} className="ivBtn bg-accentSoft text-accent text-xs px-3 py-1.5">
            <Icon name="sparkles" size={14} /> My matches
          </Link>
        )}
      </div>

      <div className="mt-3 flex items-center gap-2">
        <div className="flex -space-x-2">
          {avatars.slice(0, 5).map((c) => (
            <CandidateAvatar
              key={c.id}
              fullName={c.fullName}
              photoUrl={c.photoUrl}
              className="h-9 w-9 rounded-full border-2 border-white bg-page"
            />
          ))}
          {avatars.length > 5 && (
            <span
              className="grid h-9 w-9 place-items-center rounded-full border-2 border-white bg-accentSoft text-[11px] font-semibold text-accent"
              title={`${avatars.length - 5} more candidate${avatars.length - 5 === 1 ? "" : "s"}`}
            >
              +{avatars.length - 5}
            </span>
          )}
        </div>
        <div className="text-xs text-muted">
          {officeholderOnly
            ? <span><span className="font-medium text-ink">no declared candidates yet</span> · current officeholder shown</span>
            : <>{running.length} running</>}
        </div>
        <Link href={`/race/${r.id}`} className="ml-auto inline-flex items-center gap-0.5 text-xs font-medium text-accent">
          See all <Icon name="chevron-right" size={14} />
        </Link>
      </div>

      {/* Inline expansion — full candidate list, no navigation needed. */}
      {avatars.length > 5 && (
        <details className="mt-2">
          <summary className="cursor-pointer text-xs font-medium text-accent hover:underline">
            Show all {avatars.length} candidates ↓
          </summary>
          <ul className="mt-2 grid gap-2 sm:grid-cols-2">
            {avatars.map((c) => (
              <li key={c.id} className="flex items-center gap-2 rounded-2xl bg-page px-2 py-1.5">
                <CandidateAvatar
                  fullName={c.fullName}
                  photoUrl={c.photoUrl}
                  className="h-7 w-7 rounded-full border bg-white"
                />
                <div className="min-w-0 flex-1">
                  <Link href={`/candidate/${encodeURIComponent(c.id)}`} className="block truncate text-xs font-medium text-ink hover:text-accent">
                    {c.fullName}
                  </Link>
                  {c.currentTitle && (
                    <div className="truncate text-[10px] text-muted">{c.currentTitle}</div>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </details>
      )}
    </li>
  );
}

/**
 * Group races by office name and render a collapsed accordion when a group
 * has more than 3 races (so 52 US House districts don't flood the feed).
 * Groups are ordered: federal first, then state-executive, then state-legislative.
 * Within a group, races are sorted by district number when present.
 */
function GroupedRaceFeed({
  races,
  hasPrefs,
}: {
  races: Awaited<ReturnType<typeof api.listRaces>>;
  hasPrefs: boolean;
}) {
  const groups = new Map<string, typeof races>();
  for (const r of races) {
    const g = groups.get(r.office) ?? [];
    g.push(r);
    groups.set(r.office, g);
  }
  // Stable ordering: largest groups first usually means legislative chambers
  // at the bottom (they're collapsed anyway). Federal/statewide single-race
  // offices float to the top by virtue of having fewer items.
  const ordered = [...groups.entries()].sort((a, b) => {
    const aw = a[1].length, bw = b[1].length;
    // Single-race offices first (Governor, etc.), then larger groups.
    if ((aw <= 3) !== (bw <= 3)) return aw <= 3 ? -1 : 1;
    return a[0].localeCompare(b[0]);
  });

  return (
    <div className="space-y-3">
      {ordered.map(([office, group]) => {
        // Sort by district number if present, else by office string.
        const sorted = [...group].sort((a, b) => {
          const ad = parseInt((a.district ?? "").replace(/\D/g, ""), 10);
          const bd = parseInt((b.district ?? "").replace(/\D/g, ""), 10);
          if (Number.isFinite(ad) && Number.isFinite(bd)) return ad - bd;
          return (a.district ?? "").localeCompare(b.district ?? "");
        });
        // Small group → render flat. Large group → collapsed accordion.
        if (sorted.length <= 3) {
          return (
            <ul key={office} className="space-y-3">
              {sorted.map((r) => <RaceRow key={r.id} race={r} hasPrefs={hasPrefs} />)}
            </ul>
          );
        }
        return (
          <details key={office} className="ivCard overflow-hidden">
            <summary className="cursor-pointer list-none p-4 hover:bg-accentSoft/30">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[11px] uppercase tracking-wide text-muted">
                    {sorted[0]?.election.name}
                  </div>
                  <div className="mt-0.5 truncate text-base font-semibold">{office}</div>
                  <div className="mt-0.5 text-xs text-muted">
                    {sorted.length} races across districts {sorted[0]?.district} – {sorted[sorted.length - 1]?.district}
                  </div>
                </div>
                <Icon name="chevron-down" size={18} className="shrink-0 text-muted" />
              </div>
            </summary>
            <ul className="space-y-2 border-t border-border bg-page/40 p-3">
              {sorted.map((r) => <RaceRow key={r.id} race={r} hasPrefs={hasPrefs} />)}
            </ul>
          </details>
        );
      })}
    </div>
  );
}
