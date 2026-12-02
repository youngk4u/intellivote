import Link from "next/link";
import { api } from "@/lib/api";
import { ProConPanel } from "./pro-con-panel";
import { Icon } from "@/components/Icon";
import { CandidateActions } from "./candidate-actions";
import { MatchSummary } from "@/components/MatchSummary";
import { SurprisesList } from "@/components/SurprisesList";
import { PickButton } from "./pick-button";
import { CandidateAvatar } from "@/components/CandidateAvatar";

export const dynamic = "force-dynamic";

const PARTY_COLOR: Record<string, string> = {
  DEMOCRATIC: "bg-blue-100 text-blue-700",
  REPUBLICAN: "bg-rose-100 text-rose-700",
  INDEPENDENT: "bg-purple-100 text-purple-700",
  GREEN: "bg-emerald-100 text-emerald-700",
  LIBERTARIAN: "bg-amber-100 text-amber-700",
};

export default async function CandidatePage({ params }: { params: { id: string } }) {
  // See race/[id]/page.tsx — Next.js dynamic params can arrive URL-encoded
  // when the id contains colons. Decode once here.
  const id = decodeURIComponent(params.id);
  const [candidate, submissions, match] = await Promise.all([
    api.getCandidate(id),
    api.listSubmissions(id).catch(() => ({ support: [], oppose: [], balanceScore: 0, totals: { support: 0, oppose: 0, pending: 0 } })),
    api.getCandidateMatch(id).catch(() => ({ hasPreferences: false, score: null, perTopic: [] as never[] })),
  ]);
  const partyClass = PARTY_COLOR[candidate.party] ?? "bg-slate-100 text-slate-700";

  return (
    <div className="space-y-5">
      <Link href={`/race/${encodeURIComponent(candidate.raceId)}`} className="inline-flex items-center gap-1 text-sm text-muted hover:text-ink">
        <Icon name="chevron-left" size={16} /> View race
      </Link>

      {/* Profile header */}
      <section className="ivCard overflow-hidden">
        <div className="h-16 bg-gradient-to-br from-accent/15 to-accentSoft" />
        <div className="-mt-10 px-5 pb-5">
          <div className="flex items-end gap-3">
            <CandidateAvatar
              fullName={candidate.fullName}
              photoUrl={candidate.photoUrl}
              alt={`Portrait of ${candidate.fullName}`}
              className="h-20 w-20 rounded-3xl border-4 border-white bg-white object-cover shadow-card"
            />
            <div className="flex-1 pb-1">
              <h1 className="text-xl font-semibold leading-tight">{candidate.fullName}</h1>
              {candidate.currentTitle && (
                <p className="text-xs text-muted">{candidate.currentTitle}</p>
              )}
            </div>
          </div>

          <div className="mt-3 flex flex-wrap gap-1.5">
            <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${partyClass}`}>
              {candidate.party.toLowerCase()}
            </span>
            {candidate.birthYear && <span className="ivPillMuted">Born {candidate.birthYear}</span>}
            {candidate.hometown && (
              <span className="ivPillMuted"><Icon name="map-pin" size={12} /> {candidate.hometown}</span>
            )}
            {candidate.religion && <span className="ivPillMuted">Faith: {candidate.religion}</span>}
          </div>

          {(candidate.longBio || candidate.bio) && <p className="mt-3 text-sm leading-relaxed text-ink/80">{candidate.longBio || candidate.bio}</p>}

          {candidate.fecCandidateId && <p className="my-3 text-sm">Federal campaign filing. Confirm ballot status with your election office. <a className="text-accent underline" href={`https://www.fec.gov/data/candidate/${encodeURIComponent(candidate.fecCandidateId)}/`}>View FEC record ↗</a></p>}
          <CandidateActions candidateId={candidate.id} websiteUrl={candidate.campaignUrl} />
          <div className="mt-3">
            {candidate.declared && !candidate.raceId.startsWith("fec:") && <PickButton raceId={candidate.raceId} candidateId={candidate.id} />}
          </div>
        </div>
      </section>

      {/* Plain-English match summary (only when user has prefs) */}
      {match.hasPreferences && typeof match.score === "number" && (
        <MatchSummary score={match.score} perTopic={match.perTopic} candidateName={candidate.fullName} />
      )}

      {candidate.declared && match.hasPreferences && match.score === null && <p className="ivCard p-4 text-sm">No cited positions overlap your weighted priorities yet.</p>}

      {/* What might surprise you */}
      {candidate.surprises && candidate.surprises.length > 0 && (
        <SurprisesList surprises={candidate.surprises} candidateName={candidate.fullName} party={candidate.party} />
      )}
      {!match.hasPreferences && (
        <section className="ivCard p-4">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-2xl bg-accentSoft text-accent">
              <Icon name="sparkles" size={18} />
            </span>
            <div className="flex-1">
              <div className="text-sm font-semibold">See how you match {candidate.fullName}</div>
              <div className="text-xs text-muted">60-second quiz unlocks personalized takeaways.</div>
            </div>
            <Link href="/start" className="ivBtnPrimary text-xs px-3 py-1.5">Get match</Link>
          </div>
        </section>
      )}

      {/* Background grid */}
      {(candidate.education || candidate.priorOffices.length || candidate.endorsements.length || candidate.keyIssues.length) ? (
        <section className="grid gap-3 sm:grid-cols-2">
          {candidate.education && (
            <Card title="Education" body={candidate.education} />
          )}
          {candidate.priorOffices.length > 0 && (
            <ListCard title="Prior offices" items={candidate.priorOffices} />
          )}
          {candidate.keyIssues.length > 0 && (
            <ListCard title="Key issues" items={candidate.keyIssues} pill />
          )}
          {candidate.endorsements.length > 0 && (
            <ListCard title="Endorsements" items={candidate.endorsements} />
          )}
        </section>
      ) : null}

      {/* Positions feed */}
      <section>
        <div className="mb-2 flex items-baseline justify-between">
          <h2 className="text-lg font-semibold">Positions</h2>
          <span className="text-xs text-muted">{candidate.stances.length} topic{candidate.stances.length === 1 ? "" : "s"}</span>
        </div>
        <ul className="space-y-3">
          {candidate.stances.map((s) => {
            const tierLabel = s.stanceScore <= -0.33 ? "Left-leaning" : s.stanceScore >= 0.33 ? "Right-leaning" : "Centrist";
            const tierColor = s.stanceScore <= -0.33 ? "bg-blue-100 text-blue-700" : s.stanceScore >= 0.33 ? "bg-rose-100 text-rose-700" : "bg-slate-100 text-slate-700";
            // Pick a provenance kind from the first citation's sourceLabel so we can
            // hint the user how trustworthy this stance is at a glance.
            const firstLabel = s.citations[0]?.sourceLabel ?? "";
            const provenance = firstLabel.startsWith("LLM-extracted")
              ? { tone: "amber" as const, label: "AI-extracted", explainer: "Pulled from the candidate's own site by an LLM. Verify against the source." }
              : firstLabel.includes("voting record") || firstLabel.includes("OpenStates")
                ? { tone: "good" as const, label: "Voting record", explainer: "Derived from how this person actually voted on relevant bills." }
                : firstLabel.includes("FEC") || firstLabel.includes("Candidate website")
                  ? { tone: "good" as const, label: "Primary source", explainer: "Sourced from primary materials." }
                  : { tone: "muted" as const, label: "Source details", explainer: "See the citation for attribution." };
            const provColor =
              provenance.tone === "amber" ? "bg-amber-100 text-amber-800" :
              provenance.tone === "good" ? "bg-emerald-100 text-emerald-800" :
                                            "bg-slate-100 text-slate-700";
            const updated = new Date(s.updatedAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
            return (
              <li key={s.topicId} className="ivCard p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="font-medium">{s.topicTitle}</div>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${tierColor}`}>{tierLabel}</span>
                </div>
                <p className="mt-1 text-sm text-ink/80">{s.summary}</p>

                {/* Provenance + verify line */}
                <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold ${provColor}`}
                    title={provenance.explainer}
                  >
                    <Icon name="shield" size={10} /> {provenance.label}
                  </span>
                  <span className="text-muted">Updated {updated}</span>
                  <a
                    href="#both-sides"
                    className="text-muted underline-offset-2 hover:text-bad hover:underline"
                    title="Submit a pro or con argument disputing this stance"
                  >
                    Looks wrong?
                  </a>
                </div>

                {s.citations.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {s.citations.map((c, i) => (
                      <a key={c.url} href={c.url} target="_blank" rel="noreferrer"
                         className="inline-flex items-center gap-1 rounded-full bg-page px-2 py-0.5 text-[11px] font-medium text-accent hover:bg-accentSoft">
                        Source [{i + 1}] · {c.sourceLabel}
                      </a>
                    ))}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      {/* Pro/Con — text and video arguments from voters, surfaced equally per side */}
      <section id="both-sides">
        <div className="mb-2 flex items-baseline justify-between">
          <h2 className="text-lg font-semibold">Community arguments</h2>
          <span className="text-xs text-muted">Arguments from voters · text &amp; video</span>
        </div>
        <ProConPanel candidateId={candidate.id} candidateName={candidate.fullName} initial={submissions} />
      </section>
    </div>
  );
}

function Card({ title, body }: { title: string; body: string }) {
  return (
    <div className="ivCard p-4">
      <div className="text-[11px] uppercase tracking-wide text-muted">{title}</div>
      <p className="mt-1 text-sm">{body}</p>
    </div>
  );
}
function ListCard({ title, items, pill }: { title: string; items: string[]; pill?: boolean }) {
  return (
    <div className="ivCard p-4">
      <div className="text-[11px] uppercase tracking-wide text-muted">{title}</div>
      {pill ? (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {items.map((i) => <span key={i} className="ivPill">{i}</span>)}
        </div>
      ) : (
        <ul className="mt-1 list-disc pl-5 text-sm">
          {items.map((i) => <li key={i}>{i}</li>)}
        </ul>
      )}
    </div>
  );
}
