"use client";
import { useState } from "react";
import { Icon } from "@/components/Icon";

/**
 * Social-app-style action row under the profile header. The Save state
 * is local-only for now (no UserSavedCandidate model yet) — we'll add a
 * backing endpoint when we ship the Profile tab.
 */
export function CandidateActions({ candidateId, websiteUrl }: { candidateId: string; websiteUrl: string | null }) {
  const [saved, setSaved] = useState(false);

  async function share() {
    const url = typeof window !== "undefined" ? window.location.href : "";
    if (navigator.share) {
      try { await navigator.share({ url, title: "Candidate profile" }); } catch { /* user cancelled */ }
    } else if (url) {
      await navigator.clipboard.writeText(url).catch(() => null);
      alert("Link copied to clipboard.");
    }
  }

  return (
    <div className="mt-4 flex flex-wrap items-center gap-2">
      <button
        onClick={() => setSaved((s) => !s)}
        aria-pressed={saved}
        className={"ivBtn " + (saved ? "bg-like text-white" : "bg-page text-ink border border-border hover:bg-white")}
      >
        <Icon name="heart" size={16} /> {saved ? "Saved" : "Save"}
      </button>
      <button onClick={share} className="ivBtnGhost">
        <Icon name="share" size={16} /> Share
      </button>
      {websiteUrl && (
        <a href={websiteUrl} target="_blank" rel="noreferrer" className="ivBtnGhost">
          <Icon name="send" size={16} /> Campaign
        </a>
      )}
      <span className="ml-auto text-[11px] text-muted">id · {candidateId.slice(0, 8)}</span>
    </div>
  );
}
