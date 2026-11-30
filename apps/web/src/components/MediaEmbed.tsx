"use client";
import { useState } from "react";
import { classifyMediaUrl, type MediaKindT } from "@iv/types";
import { Icon } from "./Icon";

/**
 * Renders the media attached to a pro/con argument.
 *
 * Privacy + performance: third-party players (YouTube, Vimeo) are NOT
 * loaded until the viewer taps play — we render a lightweight facade
 * first. That means a candidate page with ten video arguments doesn't
 * ship ten iframes and ten tracking cookies on load.
 */
export function MediaEmbed({ kind, url, compact = false }: { kind: MediaKindT; url: string; compact?: boolean }) {
  const [playing, setPlaying] = useState(false);
  const classified = classifyMediaUrl(url);
  const host = classified?.host ?? safeHost(url);
  const embedUrl = classified?.embedUrl ?? url;
  const frameClass = compact ? "aspect-video max-h-48" : "aspect-video";

  if (kind === "YOUTUBE" || kind === "VIMEO") {
    if (!playing) {
      return (
        <button
          type="button"
          onClick={() => setPlaying(true)}
          className={`group relative flex w-full items-center justify-center overflow-hidden rounded-2xl bg-ink text-white ${frameClass}`}
          aria-label={`Play video from ${host}`}
        >
          <span className="grid h-12 w-12 place-items-center rounded-full bg-white/90 text-ink transition group-hover:scale-105">
            <Icon name="play" size={22} />
          </span>
          <span className="absolute bottom-2 left-3 text-[11px] text-white/80">
            <Icon name="video" size={12} className="-mt-0.5 mr-1 inline" /> {host} · loads on play
          </span>
        </button>
      );
    }
    return (
      <div className={`overflow-hidden rounded-2xl bg-ink ${frameClass}`}>
        <iframe
          src={`${embedUrl}${embedUrl.includes("?") ? "&" : "?"}autoplay=1`}
          title={`Video from ${host}`}
          className="h-full w-full"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          referrerPolicy="strict-origin-when-cross-origin"
          sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
          allowFullScreen
        />
      </div>
    );
  }
  if (kind === "VIDEO") {
    return (
      <video controls preload="metadata" className={`w-full rounded-2xl bg-ink ${frameClass}`} src={url}>
        Your browser can&apos;t play this video. <a href={url} className="underline">Open it directly.</a>
      </video>
    );
  }
  if (kind === "AUDIO") {
    return (
      <div className="rounded-2xl bg-page p-2">
        <audio controls preload="metadata" className="w-full" src={url} />
        <div className="mt-1 text-[11px] text-muted">Audio · {host}</div>
      </div>
    );
  }
  if (kind === "IMAGE") {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={url} alt="" loading="lazy" className={`w-full rounded-2xl object-cover ${compact ? "max-h-48" : "max-h-96"}`} />
    );
  }
  // LINK — a plain preview card
  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer noopener"
      className="flex items-center gap-2 rounded-2xl border border-border bg-page px-3 py-2 text-xs text-ink hover:bg-white"
    >
      <Icon name="external" size={14} className="shrink-0 text-accent" />
      <span className="min-w-0 flex-1 truncate">{url}</span>
      <span className="shrink-0 text-muted">{host}</span>
    </a>
  );
}

function safeHost(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return "link"; }
}
