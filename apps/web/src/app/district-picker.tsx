"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/Icon";
import { clientApi as api } from "@/lib/client-api";

interface Props {
  initialCd?: number | null;
  initialSldl?: number | null;
  initialSldu?: number | null;
}

/**
 * Asks the user for their three district numbers (US House, State
 * Assembly, State Senate). Without these we can't filter the race feed
 * down to JUST the races they vote in — a SF voter would see all 52 House
 * races, all 80 Assembly races, etc.
 *
 * For now this is a manual numeric input. A future enhancement would be
 * ZIP→district auto-lookup via the Census ZCTA crosswalk, but the manual
 * picker is reliable and 30 seconds of work for the user.
 */
export function DistrictPicker({ initialCd, initialSldl, initialSldu }: Props) {
  const router = useRouter();
  const [cd, setCd] = useState<string>(initialCd?.toString() ?? "");
  const [sldl, setSldl] = useState<string>(initialSldl?.toString() ?? "");
  const [sldu, setSldu] = useState<string>(initialSldu?.toString() ?? "");
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const cdN = cd ? Number(cd) : null;
    const sldlN = sldl ? Number(sldl) : null;
    const slduN = sldu ? Number(sldu) : null;
    if (cdN != null && (cdN < 1 || cdN > 52)) { setMsg("US House district must be 1–52."); return; }
    if (sldlN != null && (sldlN < 1 || sldlN > 80)) { setMsg("State Assembly district must be 1–80."); return; }
    if (slduN != null && (slduN < 1 || slduN > 40)) { setMsg("State Senate district must be 1–40."); return; }

    setSaving(true);
    setMsg(null);
    try {
      await api.setMyDistricts({
        congressionalDistrict: cdN,
        assemblyDistrict: sldlN,
        senateDistrict: slduN,
      });
      router.refresh();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Save failed.");
    } finally {
      setSaving(false);
    }
  }

  const allSet = initialCd != null && initialSldl != null && initialSldu != null;
  const [expanded, setExpanded] = useState<boolean>(!allSet);

  // Collapsed pill — districts already picked.
  if (!expanded) {
    return (
      <section className="ivCard flex items-center gap-3 p-3 text-sm">
        <span className="grid h-9 w-9 place-items-center rounded-2xl bg-accentSoft text-accent">
          <Icon name="map-pin" size={18} />
        </span>
        <div className="flex-1">
          <div className="text-[11px] uppercase tracking-wide text-muted">Your districts</div>
          <div className="font-semibold">
            CD-{initialCd} · AD-{initialSldl} · SD-{initialSldu}
          </div>
        </div>
        <button type="button" onClick={() => setExpanded(true)} className="ivBtnGhost text-xs">
          Change
        </button>
      </section>
    );
  }

  return (
    <section className="ivCard p-4">
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-accentSoft text-accent">
          <Icon name="map-pin" size={18} />
        </span>
        <div className="flex-1">
          <h2 className="text-base font-semibold">Tell us your districts</h2>
          <p className="text-xs text-muted">
            Your ZIP gets us close, but California has 52 House, 80 Assembly, and 20 Senate races
            on this ballot. Enter your district numbers so we show <strong>just yours</strong>.
            Look them up at{" "}
            <a href="https://findyourrep.legislature.ca.gov" target="_blank" rel="noreferrer" className="text-accent underline">
              findyourrep.legislature.ca.gov
            </a>.
          </p>
        </div>
      </div>

      <form onSubmit={save} className="mt-3 grid gap-2 sm:grid-cols-3">
        <NumField label="US House" placeholder="11" value={cd} onChange={setCd} min={1} max={52} />
        <NumField label="State Assembly" placeholder="17" value={sldl} onChange={setSldl} min={1} max={80} />
        <NumField label="State Senate" placeholder="11" value={sldu} onChange={setSldu} min={2} max={40} />
        <div className="sm:col-span-3 flex items-center gap-2 pt-1">
          <button type="submit" disabled={saving} className="ivBtnPrimary disabled:opacity-50">
            {saving ? "Saving…" : "Save my districts"}
          </button>
          {allSet && (
            <button
              type="button"
              onClick={() => setExpanded(false)}
              className="ivBtnGhost text-xs"
            >
              Cancel
            </button>
          )}
        </div>
        {msg && <p className="sm:col-span-3 text-xs text-bad">{msg}</p>}
      </form>
    </section>
  );
}

function NumField({
  label, placeholder, value, onChange, min, max,
}: {
  label: string; placeholder: string; value: string; onChange: (s: string) => void;
  min: number; max: number;
}) {
  return (
    <label className="block">
      <span className="text-[11px] font-medium uppercase tracking-wide text-muted">{label}</span>
      <input
        inputMode="numeric"
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 2))}
        placeholder={placeholder}
        className="mt-0.5 w-full rounded-2xl border border-border bg-page px-3 py-2 text-base font-semibold tracking-wide outline-none focus:bg-white focus:ring-2 focus:ring-accent/30"
      />
      <span className="mt-0.5 block text-[11px] text-muted">{min}–{max}</span>
    </label>
  );
}
