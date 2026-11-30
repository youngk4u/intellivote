import Link from "next/link";
import { api } from "@/lib/api";
import { CandidateAvatar } from "@/components/CandidateAvatar";

export const dynamic = "force-dynamic";

export default async function ComparePage({ params }: { params: { id: string } }) {
  const id = decodeURIComponent(params.id);
  const [race, matches] = await Promise.all([
    api.getComparison(id).catch(() => null),
    api.getRecommendations(id).catch(() => null),
  ]);
  const racePath = `/race/${encodeURIComponent(id)}`;
  if (!race) return <section className="ivCard p-6">The comparison could not be loaded. <Link className="text-accent underline" href={racePath}>Return to race</Link></section>;
  const candidates = race.candidates;
  const topics = new Map<string, string>();
  for (const c of candidates) for (const s of c.stances) topics.set(s.topicId, s.topic.title);
  const scores = new Map(matches?.ranked.map((m) => [m.candidate.id, m]));
  return <section className="space-y-5">
    <Link href={racePath} className="text-sm text-accent">← {race.office}</Link>
    <header><p className="ivKicker">{race.election.name}</p>
      <h1 className="ivTitle">Compare candidates</h1>
      <p className="mt-2 text-sm text-muted">{candidates.length} declared candidates in alphabetical order. Select a name to read their profile and community arguments.</p>
    </header>
    {candidates.length > 0 && <div className="ivCard overflow-auto" tabIndex={0} aria-label="Candidate comparison, scroll horizontally for additional candidates">
      <table className="comparison"><caption className="sr-only">Candidate positions for {race.office}</caption>
        <thead><tr><th scope="col">Candidate</th>{candidates.map(c => <th scope="col" key={c.id}>
          <CandidateAvatar fullName={c.fullName} photoUrl={c.photoUrl} className="mb-2 h-10 w-10 rounded-full bg-accentSoft"/>
          <Link className="text-accent underline" href={`/candidate/${encodeURIComponent(c.id)}`}>{c.fullName}</Link>
        </th>)}</tr></thead>
        <tbody><tr><th scope="row">Affiliation</th>{candidates.map(c => <td key={c.id} className="capitalize">{c.party.toLowerCase()}</td>)}</tr>
          {matches && <tr><th scope="row">Your agreement</th>{candidates.map(c => {
            const m = scores.get(c.id);
            return <td key={c.id}>{m ? `${Math.round(m.score)}% · ${m.perTopic.length} of ${matches.weightedTopics} issues` : "Insufficient evidence"}</td>;
          })}</tr>}
          {[...topics].sort((a,b) => a[1].localeCompare(b[1])).map(([id,title]) => <tr key={id}><th scope="row">{title}</th>{candidates.map(c => {
            const stance = c.stances.find(s => s.topicId === id);
            return <td key={c.id}>{stance ? <>{stance.summary}<div className="mt-2">{stance.citations.filter(cit => /^https?:\/\//i.test(cit.url)).map((cit,i) => <a className="mr-2 text-xs text-accent underline" key={i} href={cit.url} target="_blank" rel="noreferrer">{cit.sourceLabel || "Read source"}</a>)}</div></> : <span className="text-muted">No cited position on file</span>}</td>;
          })}</tr>)}
        </tbody>
      </table>
    </div>}
    {!topics.size && <p className="ivCard p-4 text-sm">There are no cited policy positions on file for this race yet.</p>}
    <Link className="ivBtnGhost" href={matches ? `${racePath}/recommendations` : "/quiz"}>{matches ? "View your match breakdown" : "Set your policy preferences"}</Link>
  </section>;
}
