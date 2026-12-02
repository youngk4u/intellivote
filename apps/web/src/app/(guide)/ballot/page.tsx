import Link from "next/link";
import { api } from "@/lib/api";
import { Icon } from "@/components/Icon";
import { DeadlinesCard } from "@/components/DeadlinesCard";
import { BallotPrintButton } from "./print-button";
import { CandidateAvatar } from "@/components/CandidateAvatar";

export const dynamic = "force-dynamic";

const PARTY_COLOR: Record<string, string> = {
  DEMOCRATIC: "bg-blue-100 text-blue-700",
  REPUBLICAN: "bg-rose-100 text-rose-700",
  INDEPENDENT: "bg-purple-100 text-purple-700",
};

export default async function BallotPage() {
  let picks: Awaited<ReturnType<typeof api.getBallot>> = [];
  let signedIn = true;
  try {
    picks = await api.getBallot();
  } catch {
    signedIn = false;
  }

  // Active election (next-upcoming, derived from the user's state) +
  // user's jurisdiction so the deadlines card can filter races to this
  // election's ballot.
  let activeElection: Awaited<ReturnType<typeof api.getMyDeadlines>> | null = null;
  let jurisdictionOcdId: string | undefined;
  try {
    activeElection = await api.getMyDeadlines();
  } catch { /* no state on file yet */ }
  try {
    const me = await api.getMe();
    jurisdictionOcdId = me?.jurisdictionOcdId ?? undefined;
  } catch { /* unauth */ }
  const electionDate = activeElection
    ? new Date(activeElection.electionDay)
    : null;
  const daysUntil = electionDate
    ? Math.ceil((electionDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24))
    : null;

  if (!signedIn) {
    return (
      <div className="ivCard p-6 text-center">
        <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-accentSoft text-accent">
          <Icon name="user" size={22} />
        </span>
        <h1 className="mt-3 text-lg font-semibold">Sign in to save a ballot</h1>
        <p className="mt-1 text-sm text-muted">Your picks live with your account so you can print and share them.</p>
        <Link href="/auth/signin" className="ivBtnPrimary mt-4 inline-flex">Sign in</Link>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <header className="ivCard p-5 print:shadow-none">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <span className="grid h-12 w-12 place-items-center rounded-2xl bg-accentSoft text-accent">
              <Icon name="checklist" size={22} />
            </span>
            <h1 className="mt-3 text-xl font-semibold">My ballot</h1>
            {activeElection && daysUntil !== null && daysUntil >= 0 && (
              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                  activeElection.electionType === "primary" ? "bg-amber-100 text-amber-800" :
                  activeElection.electionType === "general" ? "bg-accentSoft text-accent" :
                  activeElection.electionType === "runoff" ? "bg-rose-100 text-rose-700" :
                  "bg-slate-100 text-slate-700"
                }`}>
                  {activeElection.electionType}
                </span>
                <span className="text-sm font-medium text-ink">
                  {activeElection.electionName}
                </span>
                <span className="text-xs text-muted">
                  · {electionDate!.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}
                </span>
                {daysUntil !== null && daysUntil >= 0 && (
                  <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    daysUntil <= 14 ? "bg-rose-100 text-rose-700" : "bg-good/10 text-good"
                  }`}>
                    {daysUntil === 0 ? "Today" : daysUntil === 1 ? "Tomorrow" : `in ${daysUntil} days`}
                  </span>
                )}
              </div>
            )}
            <p className="mt-2 text-sm text-muted">
              Your tentative picks. Bring this with you when you vote — or print it for the kitchen fridge.
            </p>
          </div>
          {picks.length > 0 && <BallotPrintButton />}
        </div>
      </header>

      <div className="print:hidden">
        <DeadlinesCard jurisdiction={jurisdictionOcdId} />
      </div>

      {picks.length === 0 ? (
        <div className="ivCard p-5 text-center">
          <p className="text-sm text-muted">You haven&apos;t picked anyone yet.</p>
          <Link href="/app" className="ivBtnPrimary mt-3 inline-flex">
            <Icon name="home" size={16} /> Browse races
          </Link>
        </div>
      ) : (
        <ul className="space-y-3">
          {picks.map((p) => {
            const partyClass = PARTY_COLOR[p.candidate.party] ?? "bg-slate-100 text-slate-700";
            return (
              <li key={p.raceId} className="ivCard p-4 print:shadow-none">
                <div className="flex items-start gap-3">
                  <CandidateAvatar
                    fullName={p.candidate.fullName}
                    photoUrl={p.candidate.photoUrl}
                    className="h-14 w-14 rounded-full border bg-page object-cover"
                  />
                  <div className="flex-1">
                    <div className="text-[11px] uppercase tracking-wide text-muted">
                      {p.race.election.name} · {p.race.office}{p.race.district ? ` — ${p.race.district}` : ""}
                    </div>
                    <div className="mt-0.5 text-base font-semibold">{p.candidate.fullName}</div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ${partyClass}`}>
                        {p.candidate.party.toLowerCase()}
                      </span>
                      {p.candidate.currentTitle && (
                        <span className="text-xs text-muted">· {p.candidate.currentTitle}</span>
                      )}
                    </div>
                  </div>
                  <Link href={`/candidate/${encodeURIComponent(p.candidate.id)}`} className="ivBtnGhost text-xs px-3 py-1.5 print:hidden">
                    Open
                  </Link>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <p className="text-center text-[11px] text-muted print:mt-6">
        Generated by intelligent-voting.app · Not transmitted to any election authority.
      </p>
    </div>
  );
}
