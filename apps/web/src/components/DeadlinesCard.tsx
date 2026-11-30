"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import type { StateDeadlinesView } from "@iv/api-client";
import { Icon } from "./Icon";
import { clientApi as api } from "@/lib/client-api";

type Deadlines = StateDeadlinesView;

interface BallotRace {
  id: string;
  office: string;
  district: string | null;
  candidateCount: number;
}

const TYPE_COLOR: Record<Deadlines["electionType"], string> = {
  primary: "bg-amber-100 text-amber-800",
  general: "bg-accentSoft text-accent",
  runoff:  "bg-rose-100 text-rose-700",
  special: "bg-purple-100 text-purple-700",
  other:   "bg-slate-100 text-slate-700",
};

const fmt = (iso: string) =>
  new Date(iso + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
const fmtShort = (iso: string) =>
  new Date(iso + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" });

/**
 * Shows the user's state-specific key dates plus the races included in
 * the upcoming election. Falls back to a manual state input when we can't
 * derive a state (no ZIP yet, or guest user).
 *
 * Every state's rules differ (some mail every voter a ballot, some have no
 * early voting, many allow same-day registration) so each row carries the
 * state's own wording and the card always links to the official source.
 */
export function DeadlinesCard({ initialState, jurisdiction }: { initialState?: string; jurisdiction?: string }) {
  const [data, setData] = useState<Deadlines | null>(null);
  const [state, setState] = useState(initialState ?? "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  // Races dropdown
  const [showRaces, setShowRaces] = useState(false);
  const [racesLoading, setRacesLoading] = useState(false);
  const [races, setRaces] = useState<BallotRace[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        // Try the authenticated /mine first.
        const d = await api.getMyDeadlines();
        if (!cancelled) { setData(d); setState(d.state); }
      } catch {
        // Guest, or no ZIP yet — fall back to the state they told us (if any).
        if (!cancelled && initialState && /^[A-Z]{2}$/.test(initialState)) {
          try {
            const d = await api.getDeadlinesByState(initialState);
            if (!cancelled) setData(d);
          } catch { /* wait for manual input */ }
        }
      }
    }
    void load();
    return () => { cancelled = true; };
  }, [initialState]);

  async function loadState(s: string) {
    if (!/^[A-Z]{2}$/.test(s)) { setErr("Two-letter state code (e.g. CA)"); return; }
    setBusy(true); setErr(null);
    try {
      const d = await api.getDeadlinesByState(s);
      setData(d);
      setRaces(null);
    } catch (e) {
      const m = e instanceof Error ? e.message : "Lookup failed.";
      setErr(/404/.test(m) ? `We don't have dates for "${s}" — use a two-letter US state code.` : m);
    } finally { setBusy(false); }
  }

  async function loadRaces() {
    if (!data || races != null) return;
    setRacesLoading(true);
    try {
      // Pull every race in the user's jurisdiction (ancestor-walk handles
      // state/place hierarchy on the server), then filter by election day.
      const stateScope = `ocd-division/country:us/state:${data.state.toLowerCase()}`;
      const all = await api.listRaces(jurisdiction?.startsWith(stateScope) ? jurisdiction : stateScope);
      const matching = all
        .filter((r) => r.election.date.slice(0, 10) === data.electionDay)
        .map<BallotRace>((r) => ({
          id: r.id,
          office: r.office,
          district: r.district,
          candidateCount: r.candidates.filter((c) => (c as { declared?: boolean }).declared !== false).length || r.candidates.length,
        }))
        .sort((a, b) => a.office.localeCompare(b.office));
      setRaces(matching);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not load races.");
    } finally {
      setRacesLoading(false);
    }
  }

  function toggleRaces() {
    const next = !showRaces;
    setShowRaces(next);
    if (next) void loadRaces();
  }

  const today = new Date(); today.setHours(0, 0, 0, 0);
  const daysUntil = (iso: string) => Math.round((new Date(iso + "T00:00:00").getTime() - today.getTime()) / 86400000);

  return (
    <section className="ivCard p-5">
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-accentSoft text-accent">
          <Icon name="calendar" size={18} />
        </span>
        <div className="flex-1">
          <h2 className="text-base font-semibold">Key dates</h2>
          {data ? (
            <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
              <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${TYPE_COLOR[data.electionType]}`}>
                {data.electionType}
              </span>
              <span className="text-xs font-medium text-ink">{data.electionName}</span>
              <button
                type="button"
                onClick={() => { setData(null); setRaces(null); setShowRaces(false); }}
                className="text-[11px] text-muted underline-offset-2 hover:underline"
              >
                change state
              </button>
            </div>
          ) : (
            <p className="text-xs text-muted">Don&apos;t miss a deadline — every state runs its own clock.</p>
          )}
        </div>
      </div>

      {!data ? (
        <form
          onSubmit={(e) => { e.preventDefault(); void loadState(state.toUpperCase()); }}
          className="mt-3 flex gap-2"
        >
          <input
            value={state}
            onChange={(e) => setState(e.target.value.toUpperCase().slice(0, 2))}
            placeholder="CA"
            maxLength={2}
            aria-label="Two-letter state code"
            className="w-20 rounded-2xl border border-border bg-page px-3 py-2 text-center text-base font-semibold tracking-widest uppercase outline-none focus:bg-white focus:ring-2 focus:ring-accent/30"
          />
          <button type="submit" disabled={busy} className="ivBtnPrimary disabled:opacity-50">
            {busy ? "…" : "Show dates"}
          </button>
        </form>
      ) : daysUntil(data.electionDay) < 0 ? (
        <div className="mt-3 text-sm">
          <p>Our latest calendar for {data.state} ended on {fmt(data.electionDay)}.</p>
          <a className="text-accent underline" href={data.officialSourceUrl}>Check upcoming dates with your election office ↗</a>
        </div>
      ) : (
        <>
          <ul className="mt-3 space-y-2">
            {buildRows(data)
              // Sort chronologically — order can shift between states (e.g.
              // TX early voting starts AFTER the registration deadline).
              .sort((a, b) => a.iso.localeCompare(b.iso))
              .map((d) => (
                <DeadlineRow key={d.label} {...d} daysUntil={daysUntil(d.iso)} />
              ))}
          </ul>

          {data.registration.sameDay && (
            <p className="mt-2 flex items-start gap-1.5 rounded-2xl bg-good/10 px-3 py-2 text-xs text-emerald-900">
              <Icon name="bolt" size={14} className="mt-0.5 shrink-0" />
              <span>
                <strong>Missed the deadline?</strong> {data.state} offers same-day registration
                {data.registration.inPerson === data.electionDay ? " through Election Day" : " — see the note above"}.
              </span>
            </p>
          )}

          {/* Races on this ballot — expandable */}
          <button
            type="button"
            onClick={toggleRaces}
            className="mt-3 flex w-full items-center justify-between rounded-2xl bg-page px-3 py-2.5 text-sm font-medium hover:bg-accentSoft/40"
            aria-expanded={showRaces}
          >
            <span>
              <Icon name="checklist" size={14} className="-mt-0.5 mr-1 inline text-accent" />
              Races on this ballot
              {races && <span className="ml-2 text-xs font-normal text-muted">({races.length})</span>}
            </span>
            <Icon name={showRaces ? "chevron-down" : "chevron-right"} size={16} className="text-muted" />
          </button>
          {showRaces && (
            <div className="mt-2">
              {racesLoading ? (
                <p className="rounded-2xl bg-page px-3 py-3 text-xs text-muted">Loading races…</p>
              ) : !races || races.length === 0 ? (
                <p className="rounded-2xl bg-page px-3 py-3 text-xs text-muted">
                  No races on file for this election yet. Try{" "}
                  <code className="rounded bg-white px-1">pnpm sync:state {data.state} {new Date(data.electionDay).getFullYear()}</code>.
                </p>
              ) : (
                <ul className="space-y-1.5">
                  {races.map((r) => (
                    <li key={r.id}>
                      <Link
                        href={`/race/${r.id}`}
                        className="flex items-center justify-between gap-2 rounded-2xl bg-page px-3 py-2 text-sm hover:bg-accentSoft/40"
                      >
                        <span className="min-w-0 flex-1 truncate">
                          {r.office}{r.district ? ` — ${r.district}` : ""}
                        </span>
                        <span className="shrink-0 text-[11px] text-muted">
                          {r.candidateCount} candidate{r.candidateCount === 1 ? "" : "s"}
                        </span>
                        <Icon name="chevron-right" size={14} className="shrink-0 text-muted" />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
            <a
              href={`${process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:4000"}/deadlines/ics?state=${data.state}`}
              className="ivBtnGhost text-xs px-3 py-1.5"
            >
              <Icon name="calendar" size={14} /> Add to calendar
            </a>
            <a href={data.officialSourceUrl} target="_blank" rel="noreferrer noopener" className="text-accent hover:underline">
              Verify on the official {data.state} site →
            </a>
          </div>
          <p className="mt-2 text-[11px] text-muted">
            Dates are compiled from each state&apos;s published rules (last reviewed {fmt(data.lastReviewed)}) and can change by court order or
            legislation. Always confirm at the official source above.
          </p>
        </>
      )}
      {err && <p className="mt-2 text-xs text-bad">{err}</p>}
    </section>
  );
}

interface Row { label: string; iso: string; sub?: string; primary?: boolean }

/** Turn the structured deadlines into display rows, with the state's own caveats. */
function buildRows(d: Deadlines): Row[] {
  const rows: Row[] = [];
  const reg = d.registration;
  const regParts = [
    reg.online ? `online ${fmtShort(reg.online)}` : "no online registration",
    reg.byMail ? `by mail ${fmtShort(reg.byMail)}` : null,
    reg.inPerson ? `in person ${fmtShort(reg.inPerson)}` : null,
  ].filter(Boolean);
  if (reg.online || reg.byMail || reg.inPerson) {
    rows.push({ label: "Voter registration deadline", iso: d.voterRegistrationDeadline, sub: regParts.join(" · ") });
  } else {
    rows.push({ label: "No voter registration required", iso: d.electionDay, sub: reg.note });
  }

  const mb = d.mailBallot;
  if (mb.allMail) {
    rows.push({
      label: "Every voter is mailed a ballot",
      iso: d.earlyVoting.starts ?? d.mailBallotRequestDeadline ?? d.electionDay,
      sub: mb.requestBy ? `Need it at a different address? Request by ${fmtShort(mb.requestBy)}. Return: ${mb.returnBy}` : `Return: ${mb.returnBy}`,
    });
  } else if (mb.requestBy) {
    rows.push({ label: "Request a mail ballot by", iso: mb.requestBy, sub: `Return: ${mb.returnBy}${mb.note ? ` · ${mb.note}` : ""}` });
  }

  const ev = d.earlyVoting;
  if (ev.starts && !mb.allMail) {
    rows.push({ label: "Early voting starts", iso: ev.starts, sub: [ev.ends ? `through ${fmtShort(ev.ends)}` : null, ev.note].filter(Boolean).join(" · ") || undefined });
  } else if (ev.starts && mb.allMail) {
    rows.push({ label: "In-person voting opens", iso: ev.starts, sub: [ev.ends ? `through ${fmtShort(ev.ends)}` : null, ev.note].filter(Boolean).join(" · ") || undefined });
  } else if (ev.note) {
    rows.push({ label: "Early voting", iso: d.electionDay, sub: ev.note });
  }

  rows.push({ label: "Election Day", iso: d.electionDay, primary: true, sub: "Polls are open — check hours with your county." });
  return rows;
}

function DeadlineRow({ label, iso, sub, daysUntil, primary }: Row & { daysUntil: number }) {
  const past = daysUntil < 0;
  const urgent = !past && daysUntil <= 7;
  const tag = past ? "passed" : daysUntil === 0 ? "today" : daysUntil === 1 ? "tomorrow" : `in ${daysUntil} days`;
  const tagColor = past ? "bg-page text-muted" : urgent ? "bg-amber-100 text-amber-700" : "bg-page text-muted";
  return (
    <li className={"flex items-start justify-between gap-2 rounded-2xl px-3 py-2.5 " + (primary ? "bg-accentSoft" : "bg-page") + (past ? " opacity-70" : "")}>
      <div className="min-w-0">
        <div className={"text-sm font-medium " + (primary ? "text-accent" : "text-ink")}>{label}</div>
        <div className="text-xs text-muted">{fmt(iso)}</div>
        {sub && <div className="mt-0.5 text-[11px] leading-snug text-muted">{sub}</div>}
      </div>
      <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${tagColor}`}>{tag}</span>
    </li>
  );
}
