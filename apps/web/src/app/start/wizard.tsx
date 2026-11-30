"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Icon } from "@/components/Icon";
import { clientApi as api } from "@/lib/client-api";
import { PERSONAS, type Persona } from "./personas";

interface Topic {
  id: string; slug: string; title: string; description: string;
  leftAnchor: string; rightAnchor: string;
}

type Step = "zip" | "topics" | "done";

export function OnboardingWizard({
  essentials,
  totalTopics,
  initialZip,
}: {
  essentials: Topic[];
  totalTopics: number;
  initialZip?: string | null;
}) {
  const router = useRouter();
  // If they've already given us a ZIP previously, skip the ZIP step entirely.
  const [step, setStep] = useState<Step>(initialZip ? "topics" : "zip");

  // ZIP
  const [zip, setZip] = useState(initialZip ?? "");
  const [zipBusy, setZipBusy] = useState(false);
  const [zipMsg, setZipMsg] = useState<string | null>(null);

  // Topics — for each essential, a slider value (-1..1) and whether included
  const [picks, setPicks] = useState<Record<string, { stance: number; weight: number; included: boolean }>>(() =>
    Object.fromEntries(essentials.map((t) => [t.id, { stance: 0, weight: 0.7, included: false }])),
  );
  const [activePersona, setActivePersona] = useState<Persona | null>(null);
  const includedCount = Object.values(picks).filter((p) => p.included).length;

  // Save
  const [saving, setSaving] = useState(false);
  const [saveErr, setSaveErr] = useState<string | null>(null);

  function applyPersona(p: Persona) {
    setPicks((prev) => {
      const next = { ...prev };
      for (const t of essentials) {
        const ps = p.stancesBySlug[t.slug];
        if (ps) next[t.id] = { stance: ps.stance, weight: ps.weight, included: true };
      }
      return next;
    });
    setActivePersona(p);
  }

  async function submitZip(e: React.FormEvent) {
    e.preventDefault();
    if (!/^\d{5}$/.test(zip)) { setZipMsg("Five-digit ZIP, please."); return; }
    setZipBusy(true); setZipMsg(null);
    try {
      await api.setLocationFromZip(zip);
      setStep("topics");
    } catch (e) { setZipMsg(e instanceof Error ? e.message : "Lookup failed."); }
    finally { setZipBusy(false); }
  }

  async function saveAndContinue() {
    const prefs = Object.entries(picks).filter(([, v]) => v.included)
      .map(([topicId, v]) => ({ topicId, stance: v.stance, weight: v.weight }));
    if (prefs.length === 0) { setSaveErr("Pick at least one topic so we can match you."); return; }
    setSaving(true); setSaveErr(null);
    try {
      await api.setPreferences(prefs);
      setStep("done");
    } catch (e) { setSaveErr(e instanceof Error ? e.message : "Save failed."); }
    finally { setSaving(false); }
  }

  return (
    <div className="space-y-4">
      <ProgressBar step={step} />

      {step === "zip" && (
        <section className="ivCard p-5">
          <span className="grid h-12 w-12 place-items-center rounded-2xl bg-accentSoft text-accent">
            <Icon name="map-pin" size={22} />
          </span>
          <h1 className="mt-3 text-xl font-semibold">Where do you vote?</h1>
          <p className="mt-1 text-sm text-muted">Your ZIP helps us find nearby races. You can confirm your voting districts afterward.</p>
          <form onSubmit={submitZip} className="mt-4 flex gap-2">
            <input
              inputMode="numeric"
              maxLength={5}
              value={zip}
              onChange={(e) => setZip(e.target.value.replace(/\D/g, ""))}
              placeholder="94102"
              className="w-full rounded-2xl border border-border bg-page px-4 py-3 text-base font-semibold tracking-widest text-center outline-none focus:bg-white focus:ring-2 focus:ring-accent/30"
            />
            <button type="submit" disabled={zipBusy} className="ivBtnPrimary disabled:opacity-50">
              {zipBusy ? "…" : "Continue"}
            </button>
          </form>
          {zipMsg && <p className="mt-2 text-xs text-muted">{zipMsg}</p>}
          <p className="mt-4 text-xs text-muted">
            We never sell your data or use it for political targeting. Address is optional later if you want city-council–level accuracy.
          </p>
        </section>
      )}

      {step === "topics" && (
        <section className="space-y-3">
          <header className="ivCard p-5">
            <span className="grid h-12 w-12 place-items-center rounded-2xl bg-accentSoft text-accent">
              <Icon name="bolt" size={22} />
            </span>
            <h1 className="mt-3 text-xl font-semibold">What matters most to you?</h1>
            <p className="mt-1 text-sm text-muted">
              We&apos;ll start with the {essentials.length} topics that distinguish candidates the most. Skip
              any you&apos;re unsure about. You can refine more on the next screen.
            </p>
            <Link href="/quiz" className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-accent">
              <Icon name="sparkles" size={14} /> Or describe yourself in words instead →
            </Link>
          </header>

          {/* Persona quick-start: 10-second alternative to the slider quiz. */}
          <section className="ivCard p-4">
            <div className="flex items-baseline justify-between">
              <h2 className="text-sm font-semibold">Or start from a persona</h2>
              <span className="text-[11px] text-muted">tweak after picking</span>
            </div>
            <p className="mt-0.5 text-xs text-muted">
              We&apos;ll suggest starting positions for the {essentials.length} issues below. Review them
              before saving.
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {PERSONAS.map((p) => {
                const active = activePersona?.id === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => applyPersona(p)}
                    className={
                      "rounded-2xl border p-3 text-left transition " +
                      (active
                        ? "border-accent bg-accentSoft/60 shadow-pop"
                        : "border-border bg-page hover:bg-accentSoft/30")
                    }
                  >
                    <div className="flex items-center gap-2">
                      <span className={
                        "grid h-7 w-7 place-items-center rounded-2xl " +
                        (active ? "bg-accent text-white" : "bg-white text-accent")
                      }>
                        <Icon name={p.icon} size={14} />
                      </span>
                      <span className="text-sm font-semibold">{p.name}</span>
                    </div>
                    <p className="mt-1 text-[11px] text-muted">{p.blurb}</p>
                  </button>
                );
              })}
            </div>
            {activePersona && (
              <p className="mt-2 text-[11px] text-good">
                <Icon name="checklist" size={10} className="-mt-0.5 inline" /> Pre-filled from{" "}
                <strong>{activePersona.name}</strong>. Adjust any of the {essentials.length} below
                before saving.
              </p>
            )}
          </section>

          {essentials.map((t) => {
            const v = picks[t.id]!;
            return (
              <div key={t.id} className="ivCard p-4">
                <button
                  type="button"
                  onClick={() => setPicks((s) => ({ ...s, [t.id]: { ...v, included: !v.included } }))}
                  className="flex w-full items-start gap-3 text-left"
                >
                  <span className={
                    "mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-md border " +
                    (v.included ? "border-accent bg-accent text-white" : "border-border bg-white")
                  }>
                    {v.included && <Icon name="x" size={12} className="rotate-45" />}
                  </span>
                  <span className="flex-1">
                    <span className="font-medium">{t.title}</span>
                    <span className="ml-2 text-xs text-muted">{t.description}</span>
                  </span>
                </button>

                {v.included && (
                  <div className="mt-3 space-y-3">
                    <div>
                      <div className="flex justify-between text-[11px] text-muted">
                        <span>{t.leftAnchor}</span><span>{t.rightAnchor}</span>
                      </div>
                      <input
                        type="range" min={-1} max={1} step={0.1} value={v.stance}
                        onChange={(e) => setPicks((s) => ({ ...s, [t.id]: { ...v, stance: Number(e.target.value) } }))}
                        className="w-full accent-accent"
                      />
                      <div className="text-center text-xs font-medium text-ink">
                        {v.stance <= -0.33 ? "Lean left" : v.stance >= 0.33 ? "Lean right" : "Center"}
                        <span className="ml-2 text-muted">({v.stance.toFixed(1)})</span>
                      </div>
                    </div>
                    <div>
                      <div className="flex justify-between text-[11px] text-muted">
                        <span>I&apos;ll consider it</span><span>Critical for me</span>
                      </div>
                      <input
                        type="range" min={0.1} max={1} step={0.05} value={v.weight}
                        onChange={(e) => setPicks((s) => ({ ...s, [t.id]: { ...v, weight: Number(e.target.value) } }))}
                        className="w-full accent-accent"
                      />
                      <div className="text-center text-xs text-muted">Importance: {Math.round(v.weight * 100)}%</div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}

          {saveErr && <p className="text-center text-sm text-bad">{saveErr}</p>}

          <div className="sticky bottom-20 z-10 md:bottom-2">
            <button
              onClick={saveAndContinue}
              disabled={saving || includedCount === 0}
              className="ivBtnPrimary w-full disabled:opacity-50"
            >
              <Icon name="sparkles" size={16} />
              {saving ? "Saving…" : includedCount === 0 ? "Pick at least one" : `See my matches (${includedCount} topic${includedCount === 1 ? "" : "s"})`}
            </button>
          </div>
        </section>
      )}

      {step === "done" && (
        <section className="ivCard p-6 text-center">
          <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-good/10 text-good">
            <Icon name="checklist" size={26} />
          </span>
          <h1 className="mt-3 text-xl font-semibold">You&apos;re set up.</h1>
          <p className="mt-1 text-sm text-muted">
            We&apos;ll match you against every candidate on your ballot. Want sharper matches? You can fine-tune
            the other {totalTopics - essentials.length} topics any time.
          </p>
          <div className="mt-4 flex flex-col items-stretch gap-2 sm:flex-row sm:justify-center">
            <button onClick={() => router.push("/app")} className="ivBtnPrimary">
              <Icon name="home" size={16} /> See my ballot
            </button>
            <Link href="/quiz" className="ivBtnGhost">
              <Icon name="checklist" size={16} /> Fine-tune more
            </Link>
          </div>
        </section>
      )}
    </div>
  );
}

function ProgressBar({ step }: { step: Step }) {
  const idx = step === "zip" ? 0 : step === "topics" ? 1 : 2;
  return (
    <div className="flex items-center gap-2">
      {["Location", "Topics", "Done"].map((label, i) => (
        <div key={label} className="flex flex-1 items-center gap-2">
          <span className={
            "grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-semibold " +
            (i < idx ? "bg-good text-white" : i === idx ? "bg-accent text-white" : "bg-page text-muted border border-border")
          }>{i + 1}</span>
          <span className={"text-xs font-medium " + (i <= idx ? "text-ink" : "text-muted")}>{label}</span>
          {i < 2 && <span className={"h-px flex-1 " + (i < idx ? "bg-good" : "bg-border")} />}
        </div>
      ))}
    </div>
  );
}
