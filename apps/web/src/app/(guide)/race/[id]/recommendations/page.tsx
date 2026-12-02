import Link from "next/link";
import { api } from "@/lib/api";
import { Icon } from "@/components/Icon";
import { MatchBadge } from "@/components/MatchBadge";
import { HowToVote } from "@/components/HowToVote";
import { CandidateAvatar } from "@/components/CandidateAvatar";

export const dynamic = "force-dynamic";

const PARTY_COLOR: Record<string, string> = {
  DEMOCRATIC: "bg-blue-100 text-blue-700",
  REPUBLICAN: "bg-rose-100 text-rose-700",
  INDEPENDENT: "bg-purple-100 text-purple-700",
};

export default async function RecommendationsPage({ params }: { params: { id: string } }) {
  const id = decodeURIComponent(params.id);
  let recs: Awaited<ReturnType<typeof api.getRecommendations>> = { ranked: [], unrated: [], weightedTopics: 0 };
  let needsQuiz = false;
  let errorMsg: string | null = null;
  try {
    recs = await api.getRecommendations(id);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (msg.includes("no_preferences") || msg.startsWith("API 401")) needsQuiz = true;
    else errorMsg = msg;
  }
  const ranked = recs.ranked;
  const unrated = recs.unrated;

  if (needsQuiz) {
    return (
      <div className="ivCard p-6 text-center">
        <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-accentSoft text-accent">
          <Icon name="sparkles" size={22} />
        </span>
        <h1 className="mt-3 text-lg font-semibold">Tell us about you first</h1>
        <p className="mt-1 text-sm text-muted">Recommendations are personal — we need your stances and how much each topic matters.</p>
        <Link href="/quiz" className="ivBtnPrimary mt-4 inline-flex">
          <Icon name="sparkles" size={16} /> Take 60-second match
        </Link>
      </div>
    );
  }
  if (errorMsg) {
    return <div className="ivCard p-4 text-sm text-bad">Could not load recommendations: {errorMsg}</div>;
  }

  return (
    <div className="space-y-4">
      <header>
        <Link href={`/race/${params.id}`} className="inline-flex items-center gap-1 text-sm text-muted hover:text-ink">
          <Icon name="chevron-left" size={16} /> Race
        </Link>
        <div className="mt-2 flex items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold">For you</h1>
            <p className="text-sm text-muted">Ranked by weighted agreement with your stances. Tap any candidate to see exactly why.</p>
          </div>
          {ranked.length + unrated.length >= 2 && (
            <Link href={`/race/${params.id}/compare`} className="ivBtnGhost shrink-0 text-xs px-3 py-1.5">
              <Icon name="checklist" size={14} /> Compare
            </Link>
          )}
        </div>
      </header>

      {ranked.length === 0 && unrated.length > 0 && (
        <div className="ivCard border-l-4 border-amber-400 bg-amber-50 p-4 text-sm text-amber-900">
          <div className="flex items-start gap-2">
            <Icon name="info" size={18} className="mt-0.5" />
            <div>
              <div className="font-semibold">No matchable stance data yet for this race</div>
              <p className="mt-0.5 text-xs">
                No cited positions overlap your weighted issues. You can still compare profiles and read community arguments.
              </p>
            </div>
          </div>
        </div>
      )}

      <ol className="space-y-3">
        {ranked.map((r) => {
          const partyClass = PARTY_COLOR[r.candidate.party] ?? "bg-slate-100 text-slate-700";
          return (
            <li key={r.candidate.id} className="ivCard p-4">
              <div className="flex items-start gap-3">
                <CandidateAvatar
                  fullName={r.candidate.fullName}
                  photoUrl={r.candidate.photoUrl}
                  className="h-14 w-14 rounded-full border bg-page object-cover"
                />
                <div className="flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-[11px] font-medium uppercase tracking-wide text-muted">Agreement on {r.perTopic.length} of {recs.weightedTopics} priorities</div>
                      <div className="text-base font-semibold">{r.candidate.fullName}</div>
                      <span className={`mt-0.5 inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ${partyClass}`}>
                        {r.candidate.party.toLowerCase()}
                      </span>
                    </div>
                    <MatchBadge score={r.score} size="lg" />
                  </div>

                  <details className="mt-3">
                    <summary className="cursor-pointer text-xs font-medium text-accent">
                      Why · {r.perTopic.length} topic{r.perTopic.length === 1 ? "" : "s"}
                    </summary>
                    <ul className="mt-2 space-y-1.5">
                      {r.perTopic.map((t) => (
                        <li key={t.topicId} className="rounded-2xl bg-page p-2.5 text-xs">
                          <div className="flex items-center justify-between font-medium text-ink">
                            <span>{t.topicTitle}</span>
                            <span className={t.agreement >= 0.66 ? "text-good" : t.agreement <= 0.33 ? "text-bad" : "text-muted"}>
                              {Math.round(t.agreement * 100)}% agree
                            </span>
                          </div>
                          <div className="mt-1 text-muted">
                            You {t.userStance.toFixed(1)} · Candidate {t.candidateStance.toFixed(1)} · weight {Math.round(t.userWeight * 100)}%
                          </div>
                          {t.dealbreakerViolated && <p className="text-bad">This dealbreaker caps the overall match at 39%.</p>}
                          {t.citationUrls.map((url, i) => <a key={i} href={url} target="_blank" rel="noreferrer" className="mr-3 text-accent underline">Source {i+1}</a>)}
                        </li>
                      ))}
                    </ul>
                  </details>

                  <Link href={`/candidate/${encodeURIComponent(r.candidate.id)}`} className="mt-3 inline-flex items-center gap-0.5 text-sm font-medium text-accent">
                    Full profile <Icon name="chevron-right" size={14} />
                  </Link>
                </div>
              </div>
            </li>
          );
        })}
      </ol>

      {unrated.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-baseline justify-between">
            <h2 className="text-sm font-semibold text-muted">
              <Icon name="info" size={14} className="-mt-0.5 mr-1 inline" />
              No policy data yet ({unrated.length})
            </h2>
            <span className="text-[11px] text-muted">we can&apos;t match them yet</span>
          </div>
          <ul className="space-y-2">
            {unrated.map((u) => {
              const partyClass = PARTY_COLOR[u.candidate.party] ?? "bg-slate-100 text-slate-700";
              return (
                <li key={u.candidate.id} className="ivCard p-3 opacity-90">
                  <div className="flex items-start gap-3">
                    <CandidateAvatar
                      fullName={u.candidate.fullName}
                      photoUrl={u.candidate.photoUrl}
                      className="h-10 w-10 rounded-full border bg-page object-cover"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate font-medium">{u.candidate.fullName}</span>
                        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${partyClass}`}>
                          {u.candidate.party.toLowerCase()}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-muted">{u.reason}</p>
                    </div>
                    <Link href={`/candidate/${encodeURIComponent(u.candidate.id)}`} className="shrink-0 text-xs font-medium text-accent">
                      Profile →
                    </Link>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {(ranked.length > 0 || unrated.length > 0) && <HowToVote />}
    </div>
  );
}
