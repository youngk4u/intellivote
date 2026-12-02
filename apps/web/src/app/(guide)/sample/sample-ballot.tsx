"use client";
import { useState } from "react";
import { score } from "@iv/recommend";
import { TOPICS, CANDIDATES } from "../../../../../../packages/types/src/sample-ballot";
import "./sample.css";

type Choice = { stance: string; weight: number };
const issues = TOPICS.filter(t => ["healthcare", "taxes", "climate"].includes(t.slug));

export function SampleBallot() {
  const [choices, setChoices] = useState<Record<string, Choice>>({});
  const [open, setOpen] = useState("");
  const prefs = Object.entries(choices).filter(([,c]) => c.stance !== "").map(([topicId,c]) =>
    ({topicId, stance: Number(c.stance), weight: c.weight}));
  function update(slug: string, patch: Partial<Choice>) {
    setChoices(prev => ({...prev, [slug]: {stance: "", weight: 1, ...prev[slug], ...patch}}));
  }
  const results = CANDIDATES.map(candidate => {
    const positions = issues.map(topic => {
      const s = candidate.stances[topic.slug]!;
      return {topicId: topic.slug, topicTitle: topic.title, stanceScore: s.score, citationUrls: s.sources.map(c => c.url)};
    });
    return {candidate, result: score(prefs, positions)};
  }).sort((a,b) => b.result.total - a.result.total || a.candidate.name.localeCompare(b.candidate.name));

  return <article className="sample-guide">
    <header className="sample-head"><div className="sample-edition"><strong>Intellivote</strong><span>INTERACTIVE SAMPLE</span></div>
      <h1>Compare a mayoral race.</h1><p>Choose the issues you care about and see how three fictional candidates compare. Your choices stay on this page.</p></header>
    <div className="sample-layout"><section className="sample-choices"><h2>Your priorities</h2>
      <p>Skip any issue. Set its importance to change its influence on the score.</p>
      {issues.map(t => {
        const choice = choices[t.slug] ?? {stance: "", weight: 1};
        return <fieldset key={t.slug}><legend>{t.title}</legend>
          <label>Preferred approach<select value={choice.stance} onChange={e => update(t.slug,{stance:e.target.value})}>
            <option value="">Skip this issue</option><option value="-1">{t.leftAnchor}</option><option value="0">Between the two approaches</option><option value="1">{t.rightAnchor}</option>
          </select></label>
          {choice.stance !== "" && <label>Importance<select value={choice.weight} onChange={e => update(t.slug,{weight:Number(e.target.value)})}>
            <option value="0.25">Low</option><option value="0.5">Medium</option><option value="1">High</option>
          </select></label>}
        </fieldset>;
      })}
      <button type="button" className="sample-reset" onClick={() => {setChoices({}); setOpen("");}} disabled={!prefs.length}>Reset choices</button>
    </section><section className="sample-results"><div className="sample-resulthead"><h2>Candidate comparison</h2><span aria-live="polite">{prefs.length} of {issues.length} issues selected</span></div>
      {results.map(({candidate:c,result}) => <div className="sample-card" key={c.name}>
        <div className="sample-cardhead"><div><span className="sample-party">{c.party.toLowerCase()}</span><h3>{c.name}</h3></div>
          {result.perTopic.length > 0 && <div className="sample-score">{Math.round(result.total)}%<small>agreement</small></div>}</div>
        <p>{c.bio}</p>
        <button className="sample-toggle" aria-expanded={open === c.name} onClick={() => setOpen(open === c.name ? "" : c.name)}>{open === c.name ? "Hide" : "Read"} positions <span aria-hidden="true">{open === c.name ? "−" : "+"}</span></button>
        {open === c.name && <ul>{issues.map(t => <li key={t.slug}><b>{t.title}</b> {c.stances[t.slug]!.summary}
          {result.perTopic.some(s => s.topicId === t.slug) && <em>{Math.round(result.perTopic.find(s => s.topicId === t.slug)!.agreement * 100)}% agreement on this issue</em>}</li>)}</ul>}
      </div>)}
      <p className="sample-method">The score averages agreement on your selected issues, weighted by importance. Candidate names, party labels, and campaign spending have no weight.</p>
    </section></div>
  </article>;
}
