"use client";
import { useState } from "react";
import { Icon } from "@/components/Icon";
import { clientApi as api } from "@/lib/client-api";
import { SaveConfirmation } from "@/components/SaveConfirmation";

interface Topic {
  id: string; slug: string; title: string; leftAnchor: string; rightAnchor: string;
}
interface Extracted {
  topicId: string; topicSlug: string; topicTitle: string;
  stance: number; weight: number; evidence: string;
}

export function DescribeYourself({ topics }: { topics: Topic[] }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [source, setSource] = useState<"claude" | "keyword" | null>(null);
  const [prefs, setPrefs] = useState<Extracted[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedOk, setSavedOk] = useState(false);

  async function extract() {
    if (text.trim().length < 20) { setMsg("Write at least 20 characters about yourself."); return; }
    setBusy(true); setMsg(null);
    try {
      const res = await api.extractPreferencesFromText(text, false);
      setPrefs(res.prefs); setSource(res.source);
      if (res.prefs.length === 0) {
        setMsg(
          `Nothing extracted (via ${res.source}). Try naming specific issues — e.g., ` +
          `"pro-life on abortion", "oppose new gun laws", "support unions", "climate is critical to me". ` +
          `Or use the Slider quiz tab.`
        );
      }
    } catch (e) { setMsg(e instanceof Error ? e.message : "Extraction failed."); }
    finally { setBusy(false); }
  }
  function updatePref(i: number, patch: Partial<Extracted>) {
    setPrefs((xs) => xs.map((p, idx) => (idx === i ? { ...p, ...patch } : p)));
  }
  function removePref(i: number) { setPrefs((xs) => xs.filter((_, idx) => idx !== i)); }

  async function save() {
    if (prefs.length === 0) return;
    setSaving(true); setMsg(null);
    try {
      await api.setPreferences(prefs.map((p) => ({ topicId: p.topicId, stance: p.stance, weight: p.weight })));
      setSavedOk(true);
      setMsg(null);
    } catch (e) { setMsg(e instanceof Error ? e.message : "Save failed."); }
    finally { setSaving(false); }
  }

  const extractedIds = new Set(prefs.map((p) => p.topicId));
  const missing = topics.filter((t) => !extractedIds.has(t.id));

  return (
    <div className="space-y-4">
      <div className="ivCard p-4">
        <label htmlFor="self-desc" className="text-sm font-medium">In your own words…</label>
        <p className="mt-1 text-xs text-muted">
          For best results, name the issues you care about and how strongly. Identity (religion,
          party lean, profession) helps too — we&apos;ll mark those as inferences with lower weight
          so you can adjust before saving.
        </p>
        <details className="mt-2 text-xs">
          <summary className="cursor-pointer text-accent">See a few examples</summary>
          <ul className="mt-1 space-y-1 text-muted">
            <li>&ldquo;Catholic, pro-life on abortion, strongly pro-union, care deeply about religious liberty, skeptical of new gun laws.&rdquo;</li>
            <li>&ldquo;Progressive on climate and healthcare, want a public option. Support LGBTQ+ rights. Moderate on taxes.&rdquo;</li>
            <li>&ldquo;Independent. Fiscal conservative, social liberal. Big on voting rights and election integrity.&rdquo;</li>
          </ul>
        </details>
        <textarea
          id="self-desc"
          rows={5}
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={4000}
          className="mt-2 w-full rounded-2xl border border-border bg-page p-3 text-sm placeholder:text-muted/60 focus:bg-white focus:outline-none focus:ring-2 focus:ring-accent/30"
          placeholder='e.g. "I&apos;m Catholic, pro-life on abortion but strongly pro-union and care deeply about religious liberty…"'
        />
        <div className="mt-2 flex items-center justify-between">
          <span className="text-xs text-muted">{text.length} / 4000</span>
          <button onClick={extract} disabled={busy} className="ivBtnPrimary disabled:opacity-50">
            <Icon name="sparkles" size={16} /> {busy ? "Reading…" : "Extract preferences"}
          </button>
        </div>
        {msg && <p className="mt-2 text-xs text-muted">{msg}</p>}
      </div>

      {prefs.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-medium">
              Found {prefs.length} stance{prefs.length === 1 ? "" : "s"}
              <span className="ml-2 ivPillMuted">
                via {source === "claude" ? "Claude" : "keyword matcher"}
              </span>
            </h3>
            <p className="text-xs text-muted">Review &amp; edit before saving.</p>
          </div>

          {prefs.map((p, i) => (
            <div key={p.topicId} className="ivCard p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="font-medium">{p.topicTitle}</div>
                <button onClick={() => removePref(i)} className="text-muted hover:text-bad" aria-label="Remove">
                  <Icon name="x" size={16} />
                </button>
              </div>
              {p.evidence && <p className="mt-1 text-xs italic text-muted">&ldquo;{p.evidence}&rdquo;</p>}
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <label className="text-xs text-muted">
                  Stance: <span className="font-medium text-ink">{p.stance.toFixed(1)}</span>
                  <input type="range" min={-1} max={1} step={0.1} value={p.stance}
                    onChange={(e) => updatePref(i, { stance: Number(e.target.value) })}
                    className="mt-1 w-full accent-accent" />
                </label>
                <label className="text-xs text-muted">
                  Importance: <span className="font-medium text-ink">{Math.round(p.weight * 100)}%</span>
                  <input type="range" min={0} max={1} step={0.05} value={p.weight}
                    onChange={(e) => updatePref(i, { weight: Number(e.target.value) })}
                    className="mt-1 w-full accent-accent" />
                </label>
              </div>
            </div>
          ))}

          <button onClick={save} disabled={saving} className="ivBtnPrimary w-full disabled:opacity-50">
            {saving ? "Saving…" : "Save these preferences"}
          </button>

          {savedOk && (
            <SaveConfirmation message={`Saved ${prefs.length} preference${prefs.length === 1 ? "" : "s"} to this browser.`} />
          )}
        </div>
      )}

      {prefs.length > 0 && missing.length > 0 && (
        <details className="ivCard p-4 text-sm">
          <summary className="cursor-pointer font-medium text-accent">
            Topics not yet rated ({missing.length})
          </summary>
          <p className="mt-1 text-xs text-muted">Switch to the Slider quiz tab to rate any of these by hand.</p>
          <ul className="mt-2 flex flex-wrap gap-1.5">
            {missing.map((t) => <li key={t.id} className="ivPillMuted">{t.title}</li>)}
          </ul>
        </details>
      )}
    </div>
  );
}
