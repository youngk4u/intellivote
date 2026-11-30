"use client";
import { useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/Icon";
import { clientApi as api } from "@/lib/client-api";
import { SaveConfirmation } from "@/components/SaveConfirmation";
import { STATEMENTS, type Statement } from "./statements";

interface Topic {
  id: string; slug: string; title: string;
}

type Verdict = "agree" | "disagree" | "skip";
interface Response { statementId: string; verdict: Verdict; strong?: boolean }

/**
 * Quick "swipe through statements" quiz. For each statement the user can:
 *   - Agree (apply agreeStance to that topic)
 *   - Disagree (apply -agreeStance)
 *   - Skip (no signal)
 *   - "Strongly" variant raises the weight from 0.5 → 0.9 for that topic.
 *
 * Multiple statements for the same topic are averaged.
 */
export function SwipeQuiz({ topics }: { topics: Topic[] }) {
  const topicBySlug = useMemo(() => new Map(topics.map((t) => [t.slug, t])), [topics]);
  // Only show statements whose topic exists in the DB taxonomy.
  const deck = useMemo(() => STATEMENTS.filter((s) => topicBySlug.has(s.topicSlug)), [topicBySlug]);

  const [i, setI] = useState(0);
  const [responses, setResponses] = useState<Response[]>([]);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const current = deck[i];
  const done = i >= deck.length;

  function record(v: Verdict, strong = false) {
    if (!current) return;
    setResponses((r) => [...r, { statementId: current.id, verdict: v, strong }]);
    setI((idx) => idx + 1);
  }

  // Keyboard shortcuts: ← disagree, → agree, ↓ skip, shift+arrow = strong
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (done) return;
      const strong = e.shiftKey;
      if (e.key === "ArrowLeft")  { e.preventDefault(); record("disagree", strong); }
      else if (e.key === "ArrowRight") { e.preventDefault(); record("agree", strong); }
      else if (e.key === "ArrowDown")  { e.preventDefault(); record("skip"); }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [current, done]);  // eslint-disable-line react-hooks/exhaustive-deps

  async function save() {
    // Aggregate responses per topic: average stance, max weight.
    const byTopic = new Map<string, { topicId: string; stances: number[]; weight: number }>();
    for (const r of responses) {
      if (r.verdict === "skip") continue;
      const stmt = STATEMENTS.find((s) => s.id === r.statementId);
      if (!stmt) continue;
      const topic = topicBySlug.get(stmt.topicSlug);
      if (!topic) continue;
      const stance = r.verdict === "agree" ? stmt.agreeStance : -stmt.agreeStance;
      const weight = r.strong ? 0.9 : 0.5;
      const cell = byTopic.get(topic.id) ?? { topicId: topic.id, stances: [], weight: 0 };
      cell.stances.push(stance);
      cell.weight = Math.max(cell.weight, weight);
      byTopic.set(topic.id, cell);
    }
    const prefs = [...byTopic.values()].map((c) => ({
      topicId: c.topicId,
      stance: c.stances.reduce((s, v) => s + v, 0) / c.stances.length,
      weight: c.weight,
    }));
    if (prefs.length === 0) { setErr("Pick a side on at least one statement first."); return; }
    setSaving(true); setErr(null);
    try {
      await api.setPreferences(prefs);
      setSaved(true);
    } catch (e) { setErr(e instanceof Error ? e.message : "Failed to save."); }
    finally { setSaving(false); }
  }

  if (deck.length === 0) {
    return <p className="ivCard p-4 text-sm text-muted">No matching topics — set up the DB first.</p>;
  }

  if (done) {
    const decided = responses.filter((r) => r.verdict !== "skip").length;
    return (
      <div className="space-y-4">
        <section className="ivCard p-5 text-center">
          <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-good/10 text-good">
            <Icon name="checklist" size={28} />
          </span>
          <h2 className="mt-3 text-lg font-semibold">All {deck.length} done.</h2>
          <p className="mt-1 text-sm text-muted">
            You took a position on {decided} of {deck.length}. Ready to save?
          </p>
          {err && <p className="mt-2 text-sm text-bad">{err}</p>}
          <button
            onClick={save}
            disabled={saving}
            className="ivBtnPrimary mt-4 disabled:opacity-50"
          >
            {saving ? "Saving…" : "Save my preferences"}
          </button>
          <button
            onClick={() => { setI(0); setResponses([]); setSaved(false); }}
            className="ivBtnGhost ml-2 mt-4"
          >
            Start over
          </button>
        </section>
        {saved && (
          <SaveConfirmation message={`Saved preferences from your ${decided} answers.`} />
        )}
      </div>
    );
  }

  const percent = Math.round((i / deck.length) * 100);
  return (
    <div className="space-y-4">
      {/* Progress */}
      <div className="space-y-1">
        <div className="flex justify-between text-[11px] text-muted">
          <span>{i + 1} of {deck.length}</span>
          <span>{percent}%</span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-page">
          <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${percent}%` }} />
        </div>
      </div>

      {/* Card */}
      <section className="ivCard relative p-6 shadow-pop">
        <div className="text-[11px] uppercase tracking-wide text-muted">
          {topicBySlug.get(current!.topicSlug)?.title}
        </div>
        <p className="mt-2 text-lg font-medium leading-snug text-ink">
          “{current!.text}”
        </p>

        {/* Verdict buttons */}
        <div className="mt-5 grid grid-cols-3 gap-2">
          <button
            onClick={() => record("disagree")}
            className="rounded-2xl bg-rose-50 px-3 py-3 text-sm font-semibold text-rose-700 hover:bg-rose-100"
            aria-label="Disagree"
          >
            <Icon name="thumbs-down" size={16} /> Disagree
          </button>
          <button
            onClick={() => record("skip")}
            className="rounded-2xl bg-page px-3 py-3 text-sm font-medium text-muted hover:bg-slate-100"
            aria-label="Skip"
          >
            Skip
          </button>
          <button
            onClick={() => record("agree")}
            className="rounded-2xl bg-emerald-50 px-3 py-3 text-sm font-semibold text-emerald-700 hover:bg-emerald-100"
            aria-label="Agree"
          >
            <Icon name="thumbs-up" size={16} /> Agree
          </button>
        </div>

        {/* Strong feeling row */}
        <div className="mt-2 grid grid-cols-2 gap-2">
          <button
            onClick={() => record("disagree", true)}
            className="rounded-2xl border border-rose-300 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-rose-700 hover:bg-rose-50"
          >
            Strongly disagree
          </button>
          <button
            onClick={() => record("agree", true)}
            className="rounded-2xl border border-emerald-300 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-emerald-700 hover:bg-emerald-50"
          >
            Strongly agree
          </button>
        </div>

        <p className="mt-3 text-center text-[11px] text-muted">
          Keyboard: ← disagree · → agree · ↓ skip · hold <kbd className="rounded border border-border bg-page px-1">Shift</kbd> for strong
        </p>
      </section>
    </div>
  );
}
