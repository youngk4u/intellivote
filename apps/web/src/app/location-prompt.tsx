"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/Icon";
import { clientApi as api } from "@/lib/client-api";

interface Props {
  /** ZIP already saved on the user — if present we show a collapsed "Voting in X" pill. */
  initialZip?: string | null;
}

export function LocationPrompt({ initialZip }: Props = {}) {
  const router = useRouter();
  const [zip, setZip] = useState(initialZip ?? "");
  const [savedZip, setSavedZip] = useState<string | null>(initialZip ?? null);
  // When a ZIP is on file we collapse into pill-mode; user can expand to change it.
  const [editing, setEditing] = useState<boolean>(!initialZip);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [source, setSource] = useState<"zippopotam" | "civic" | "fixture" | null>(null);
  const [reason, setReason] = useState<string | null>(null);
  const [resolvedDistricts, setResolvedDistricts] = useState<{
    assemblyDistrict: number | null;
    senateDistrict: number | null;
    congressionalDistrict: number | null;
  } | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!/^\d{5}$/.test(zip)) {
      setMsg("Enter a 5-digit ZIP code.");
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      const res = await api.setLocationFromZip(zip);
      setSource(res.source);
      setReason(res.reason ?? null);
      setSavedZip(zip);
      setEditing(false);
      // Show which districts were auto-resolved (any that came back).
      if (res.districts) {
        setResolvedDistricts({
          assemblyDistrict: res.districts.assemblyDistrict,
          senateDistrict: res.districts.senateDistrict,
          congressionalDistrict: res.districts.congressionalDistrict,
        });
      }
      setMsg(`Got it — your ballot is set.`);
      router.refresh();
    } catch (e) {
      setMsg("We could not resolve that ZIP. Your saved location is unchanged. Try again or browse the directory.");
    } finally {
      setBusy(false);
    }
  }

  // Collapsed pill — already have a ZIP on file.
  if (!editing && savedZip) {
    return (
      <section className="ivCard flex items-center gap-3 p-3 text-sm">
        <span className="grid h-9 w-9 place-items-center rounded-2xl bg-accentSoft text-accent">
          <Icon name="map-pin" size={18} />
        </span>
        <div className="flex-1">
          <div className="text-[11px] uppercase tracking-wide text-muted">Voting in</div>
          <div className="font-semibold">ZIP {savedZip}</div>
        </div>
        <button
          type="button"
          onClick={() => setEditing(true)}
          className="ivBtnGhost text-xs"
        >
          Change
        </button>
      </section>
    );
  }

  // Full prompt.
  return (
    <section className="ivCard p-4">
      <form onSubmit={submit} className="flex items-center gap-2">
        <span className="grid h-9 w-9 place-items-center rounded-2xl bg-accentSoft text-accent">
          <Icon name="map-pin" size={18} />
        </span>
        <div className="flex-1">
          <label htmlFor="zip" className="block text-xs font-medium text-muted">Where do you vote?</label>
          <input
            id="zip"
            inputMode="numeric"
            maxLength={5}
            value={zip}
            onChange={(e) => setZip(e.target.value.replace(/\D/g, ""))}
            placeholder="ZIP code (e.g. 94102)"
            className="mt-0.5 w-full bg-transparent text-base font-semibold outline-none placeholder:text-muted/60"
          />
        </div>
        <button type="submit" disabled={busy} className="ivBtnPrimary disabled:opacity-50">
          {busy ? "…" : "Find ballot"}
        </button>
        {savedZip && (
          <button
            type="button"
            onClick={() => { setZip(savedZip); setEditing(false); setMsg(null); }}
            className="ivBtnGhost text-xs"
          >
            Cancel
          </button>
        )}
      </form>
      {msg && (
        <div className="mt-2 space-y-1 text-xs">
          <p className="text-muted">
            {msg}
            {source === "zippopotam" && (
              <span className="ml-1 text-good">(live, via Zippopotam)</span>
            )}
            {source === "civic" && (
              <span className="ml-1 text-good">(live, via Google Civic)</span>
            )}
            {source === "fixture" && (
              <span className="ml-1 text-amber-700">(fixture data)</span>
            )}
          </p>
          {resolvedDistricts && (resolvedDistricts.assemblyDistrict != null || resolvedDistricts.senateDistrict != null || resolvedDistricts.congressionalDistrict != null) && (
            <p className="rounded-md bg-emerald-50 px-2 py-1 text-emerald-900">
              <Icon name="map-pin" size={11} className="-mt-0.5 inline" /> Auto-detected districts:
              {resolvedDistricts.congressionalDistrict != null && <span className="ml-1 font-medium">CD-{resolvedDistricts.congressionalDistrict}</span>}
              {resolvedDistricts.assemblyDistrict != null && <span className="ml-1 font-medium">AD-{resolvedDistricts.assemblyDistrict}</span>}
              {resolvedDistricts.senateDistrict != null && <span className="ml-1 font-medium">SD-{resolvedDistricts.senateDistrict}</span>}
              <span className="ml-1 text-emerald-700">— edit below if wrong.</span>
            </p>
          )}
          {source === "fixture" && reason && (
            <p className="rounded-md bg-amber-50 px-2 py-1 text-amber-900">
              Why: <code>{reason}</code>
            </p>
          )}
        </div>
      )}
    </section>
  );
}
