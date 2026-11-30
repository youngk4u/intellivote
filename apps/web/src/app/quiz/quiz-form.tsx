"use client";
import { useState } from "react";
import { Icon } from "@/components/Icon";
import { clientApi as api } from "@/lib/client-api";
import { SaveConfirmation } from "@/components/SaveConfirmation";

interface Topic {
  id: string; slug: string; title: string; description: string;
  leftAnchor: string; rightAnchor: string;
}
interface ExistingPref { topicId: string; stance: number; weight: number; dealbreaker?: boolean }

type Cell = { stance: number; weight: number; included: boolean; dealbreaker: boolean };

export function QuizForm({ topics, existing = [] }: { topics: Topic[]; existing?: ExistingPref[] }) {
  // Topics with a saved stance pre-fill (checkbox on, saved values in the sliders);
  // everything else starts blank.
  const savedById = new Map(existing.map((p) => [p.topicId, p]));
  const [state, setState] = useState<Record<string, Cell>>(() =>
    Object.fromEntries(
      topics.map((t) => {
        const prior = savedById.get(t.id);
        return [
          t.id,
          prior
            ? { stance: prior.stance, weight: prior.weight, dealbreaker: prior.dealbreaker ?? false, included: true }
            : { stance: 0, weight: 0.5, dealbreaker: false, included: false },
        ];
      }),
    ),
  );
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [savedCount, setSavedCount] = useState<number>(0);

  async function save() {
    const prefs = Object.entries(state).filter(([, v]) => v.included)
      .map(([topicId, v]) => ({ topicId, stance: v.stance, weight: v.weight, dealbreaker: v.dealbreaker }));
    if (!topics.length) return;
    setSaving(true);
    try {
      await api.replacePreferences(prefs);
      setSavedCount(prefs.length);
      setMsg(prefs.length ? null : "Your saved priorities have been cleared.");
    } catch (e) { setMsg(e instanceof Error ? e.message : "Failed to save."); }
    finally { setSaving(false); }
  }

  return (
    <div className="space-y-3">
      {topics.map((t) => {
        const v = state[t.id]!;
        return (
          <div key={t.id} className={"ivCard p-4 " + (v.dealbreaker ? "ring-2 ring-rose-400/50" : "")}>
            <label className="flex items-start gap-3">
              <input
                type="checkbox"
                checked={v.included}
                onChange={(e) =>
                  setState((s) => ({ ...s, [t.id]: { ...v, included: e.target.checked } }))
                }
                className="mt-1 h-4 w-4 accent-accent"
              />
              <div className="flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium">{t.title}</span>
                  <div className="flex items-center gap-1.5">
                    {v.dealbreaker && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-rose-700">
                        <Icon name="bolt" size={10} /> Dealbreaker
                      </span>
                    )}
                    {v.included && <span className="ivPill">Included</span>}
                  </div>
                </div>
                <p className="mt-1 text-xs text-muted">{t.description}</p>
                {v.included && (
                  <div className="mt-3 space-y-3">
                    <div>
                      <div className="flex justify-between text-[11px] text-muted">
                        <span>{t.leftAnchor}</span><span>{t.rightAnchor}</span>
                      </div>
                      <input
                        type="range" min={-1} max={1} step={0.1} value={v.stance}
                        onChange={(e) =>
                          setState((s) => ({ ...s, [t.id]: { ...v, stance: Number(e.target.value) } }))
                        }
                        className="w-full accent-accent"
                      />
                      <div className="text-xs text-muted">Stance: <span className="font-medium text-ink">{v.stance.toFixed(1)}</span></div>
                    </div>
                    <div>
                      <div className="text-xs text-muted">Importance: <span className="font-medium text-ink">{Math.round(v.weight * 100)}%</span></div>
                      <input
                        type="range" min={0} max={1} step={0.05} value={v.weight}
                        onChange={(e) =>
                          setState((s) => ({ ...s, [t.id]: { ...v, weight: Number(e.target.value) } }))
                        }
                        className="w-full accent-accent"
                      />
                    </div>
                    {/* Dealbreaker toggle — non-negotiable disagreement caps the match at 39. */}
                    <label className="flex items-start gap-2 rounded-2xl bg-page p-2.5 text-xs text-muted">
                      <input
                        type="checkbox"
                        checked={v.dealbreaker}
                        onChange={(e) =>
                          setState((s) => ({ ...s, [t.id]: { ...v, dealbreaker: e.target.checked } }))
                        }
                        className="mt-0.5 h-4 w-4 accent-rose-600"
                      />
                      <span>
                        <strong className="text-ink">Dealbreaker:</strong> if a candidate disagrees on
                        this, drop their overall match to Weak — no matter how aligned they are
                        elsewhere.
                      </span>
                    </label>
                  </div>
                )}
              </div>
            </label>
          </div>
        );
      })}

      <button onClick={save} disabled={saving} className="ivBtnPrimary w-full disabled:opacity-50">
        <Icon name="checklist" size={16} /> {saving ? "Saving…" : "Save preferences"}
      </button>
      {msg && <p className="text-center text-sm text-muted">{msg}</p>}
      {savedCount > 0 && (
        <SaveConfirmation message={`Saved ${savedCount} preference${savedCount === 1 ? "" : "s"} to this browser.`} />
      )}
    </div>
  );
}
