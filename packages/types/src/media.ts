/**
 * Media links on pro/con arguments.
 *
 * Pure, dependency-free, shared by the API (validation + classification at
 * write time) and the web app (live preview in the composer + rendering).
 * We deliberately support LINKS rather than file uploads: a voter who wants
 * to post a video argument hosts it on YouTube/Vimeo (or any https host for
 * a direct .mp4) and pastes the URL. That keeps the MVP out of the
 * object-storage/transcoding business and lets the platform's own
 * moderation + takedown rules apply.
 */

export type MediaKind = "YOUTUBE" | "VIMEO" | "VIDEO" | "AUDIO" | "IMAGE" | "LINK";

export interface ClassifiedMedia {
  kind: MediaKind;
  /** The URL as the user gave it (normalized to https). */
  url: string;
  /** For YOUTUBE / VIMEO: the privacy-friendly embed URL. Otherwise same as `url`. */
  embedUrl: string;
  /** Hostname, for the "via youtube.com" label. */
  host: string;
}

const YT_HOSTS = new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be", "www.youtube-nocookie.com"]);
const VIMEO_HOSTS = new Set(["vimeo.com", "www.vimeo.com", "player.vimeo.com"]);

/** Extract an 11-char YouTube video id from any of the usual URL shapes. */
export function youtubeId(u: URL): string | null {
  if (u.hostname === "youtu.be") return clean(u.pathname.slice(1));
  if (u.pathname === "/watch") return clean(u.searchParams.get("v"));
  const m = u.pathname.match(/^\/(?:embed|shorts|live|v)\/([A-Za-z0-9_-]{11})/);
  return m ? m[1]! : null;
  function clean(s: string | null): string | null {
    return s && /^[A-Za-z0-9_-]{11}$/.test(s) ? s : null;
  }
}

export function vimeoId(u: URL): string | null {
  const m = u.pathname.match(/^\/(?:video\/)?(\d{6,12})(?:\/|$)/);
  return m ? m[1]! : null;
}

/**
 * Classify a user-supplied media URL. Returns null when the URL is not
 * https, not parseable, or points at something we refuse to embed.
 */
export function classifyMediaUrl(raw: string): ClassifiedMedia | null {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  if (u.protocol !== "https:") return null;
  if (u.username || u.password) return null;
  const host = u.hostname.toLowerCase();
  const url = u.toString();

  if (YT_HOSTS.has(host)) {
    const id = youtubeId(u);
    if (!id) return null;
    return { kind: "YOUTUBE", url, embedUrl: `https://www.youtube-nocookie.com/embed/${id}`, host: "youtube.com" };
  }
  if (VIMEO_HOSTS.has(host)) {
    const id = vimeoId(u);
    if (!id) return null;
    return { kind: "VIMEO", url, embedUrl: `https://player.vimeo.com/video/${id}?dnt=1`, host: "vimeo.com" };
  }
  const path = u.pathname.toLowerCase();
  if (/\.(mp4|webm|mov|m4v)$/.test(path)) return { kind: "VIDEO", url, embedUrl: url, host };
  if (/\.(mp3|m4a|wav|ogg|aac)$/.test(path)) return { kind: "AUDIO", url, embedUrl: url, host };
  if (/\.(png|jpe?g|gif|webp|avif)$/.test(path)) return { kind: "IMAGE", url, embedUrl: url, host };
  return { kind: "LINK", url, embedUrl: url, host };
}
