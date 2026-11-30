"use client";
import { useState } from "react";

/**
 * Candidate avatar that gracefully falls back to a deterministic DiceBear
 * SVG when the upstream image (OpenStates, FEC, state-gov sites, etc.)
 * 404s, hot-link-blocks, or otherwise fails to load.
 *
 * Why this exists: many state-government photo hosts return errors or
 * redirect to a generic placeholder when fetched from a non-origin Referer,
 * which produces the dreaded broken-image icon. The pattern
 * `photoUrl ?? dicebear` only handles the *null* case — not the
 * fails-to-load case. This component handles both.
 */
export function CandidateAvatar({
  fullName,
  photoUrl,
  className,
  alt,
}: {
  fullName: string;
  photoUrl?: string | null;
  className?: string;
  alt?: string;
}) {
  const fallback = `https://api.dicebear.com/9.x/avataaars-neutral/svg?seed=${encodeURIComponent(fullName)}`;
  const [src, setSrc] = useState<string>(photoUrl ?? fallback);

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt ?? fullName}
      onError={() => {
        // Only swap once — avoids an infinite loop if DiceBear itself fails.
        if (src !== fallback) setSrc(fallback);
      }}
      // DiceBear SVGs are tiny and don't benefit from lazy-loading; the
      // candidate photos sometimes do, so let the browser decide.
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      className={className}
    />
  );
}
