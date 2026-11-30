"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { classifyMediaUrl, MAX_VIDEO_BYTES, type SubmissionView, type SubmissionsResponse } from "@iv/types";
import { Icon } from "@/components/Icon";
import { MediaEmbed } from "@/components/MediaEmbed";
import { clientApi as api } from "@/lib/client-api";

type Side = "SUPPORT" | "OPPOSE";

interface Props {
  candidateId: string;
  candidateName: string;
  initial: SubmissionsResponse;
}

/**
 * "Both sides" — the balanced pro/con feed plus the composer.
 *
 * Design rules (see ARCHITECTURE.md §7):
 *  - Support and Oppose are always rendered side-by-side with equal weight.
 *  - Ranking within a side is by Wilson lower bound (server), not raw votes.
 *  - Every argument can carry one video/audio/image LINK; it's embedded
 *    inline so a voter can watch a 60-second case for or against a
 *    candidate without leaving the page.
 *  - Voting is one tap, idempotent, and reversible.
 */
export function ProConPanel({ candidateId, candidateName, initial }: Props) {
  const [data, setData] = useState<SubmissionsResponse>(initial);
  const [side, setSide] = useState<Side>("SUPPORT");
  const [body, setBody] = useState("");
  const [citation, setCitation] = useState("");
  const [mediaUrl, setMediaUrl] = useState("");
  const [video, setVideo] = useState<File | null>(null);
  const [showMedia, setShowMedia] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);

  const media = useMemo(() => (mediaUrl.trim() ? classifyMediaUrl(mediaUrl) : null), [mediaUrl]);
  const mediaInvalid = mediaUrl.trim().length > 0 && !media;
  const citationInvalid = citation.trim().length > 0 && !isHttpsUrl(citation);
  const tooShort = body.trim().length < 20;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    if (tooShort) { setMsg({ tone: "err", text: "Make your argument at least 20 characters." }); return; }
    if (mediaInvalid) { setMsg({ tone: "err", text: "That media link isn't something we can embed. Use a YouTube or Vimeo link, or a direct https video/audio/image file." }); return; }
    if (citationInvalid) { setMsg({ tone: "err", text: "Citations must be https links." }); return; }
    if (submitting) return;
    if (video && video.size > MAX_VIDEO_BYTES) { setMsg({tone: "err", text: "Choose a video under 8 MiB or paste a video link."}); return; }
    setSubmitting(true);
    try {
      const videoBase64 = video ? await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error("The selected file could not be read."));
        reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
        reader.readAsDataURL(video);
      }) : undefined;
      const res = await api.createSubmission({
        videoBase64,
        candidateId,
        side,
        body: body.trim(),
        citations: citation.trim() ? [citation.trim()] : [],
        mediaUrl: media ? media.url : undefined,
      });
      setVideo(null); setBody(""); setCitation(""); setMediaUrl(""); setShowMedia(false);
      setData((d) => ({ ...d, totals: { ...d.totals, pending: d.totals.pending + 1 } }));
      setMsg({
        tone: "ok",
        text: res.mediaKind
          ? "Posted with your media. It will appear once a moderator approves it."
          : "Posted. It will appear once a moderator approves it.",
      });
    } catch (err) {
      const text = err instanceof Error ? err.message : "Failed to submit.";
      setMsg({
        tone: "err",
        text: /401|403/.test(text)
          ? "Sign in (and confirm you're 18+) to post an argument."
          : /invalid_video|413/.test(text) ? "Choose an MP4 or WebM file up to 8 MiB."
          : /unsupported_media/.test(text)
            ? "That media link isn't supported. Use YouTube, Vimeo, or a direct https file."
            : text,
      });
    } finally { setSubmitting(false); }
  }

  function onVoted(id: string, s: Side, patch: Pick<SubmissionView, "upvotes" | "downvotes" | "myVote">) {
    setData((d) => {
      const key = s === "SUPPORT" ? "support" : "oppose";
      return { ...d, [key]: d[key].map((x) => (x.id === id ? { ...x, ...patch } : x)) };
    });
  }

  const balancePct = Math.round(data.balanceScore * 100);
  const underRepresented: Side | null =
    data.totals.support === data.totals.oppose ? null : data.totals.support < data.totals.oppose ? "SUPPORT" : "OPPOSE";

  return (
    <div className="space-y-4">
      {/* Balance meter — the honest signal of how one-sided the feed is */}
      <div className="ivCard p-3">
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-ink">
            {data.totals.support} for · {data.totals.oppose} against
            {data.totals.pending > 0 && <span className="text-muted"> · {data.totals.pending} awaiting review</span>}
          </span>
          <span className="ivPillMuted">Balance {balancePct}%</span>
        </div>
        <div className="mt-2 flex h-2 overflow-hidden rounded-full bg-page">
          <div className="bg-good" style={{ width: `${sharePct(data.totals.support, data.totals.oppose)}%` }} />
          <div className="bg-bad" style={{ width: `${sharePct(data.totals.oppose, data.totals.support)}%` }} />
        </div>
        {underRepresented && (
          <button
            type="button"
            onClick={() => { setSide(underRepresented); document.getElementById("argument-composer")?.scrollIntoView({ behavior: "smooth", block: "center" }); }}
            className="mt-2 text-[11px] font-medium text-accent hover:underline"
          >
            The {underRepresented === "SUPPORT" ? "support" : "opposition"} side is under-represented — add the missing argument →
          </button>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <SideColumn title={`For ${candidateName}`} side="SUPPORT" items={data.support} onVoted={onVoted} />
        <SideColumn title={`Against ${candidateName}`} side="OPPOSE" items={data.oppose} onVoted={onVoted} />
      </div>

      {/* Composer */}
      <form id="argument-composer" onSubmit={submit} className="ivCard p-4">
        <div className="mb-2 flex items-center justify-between gap-2">
          <div className="text-sm font-medium">Add your argument</div>
          <div className="flex rounded-full border border-border p-0.5" role="radiogroup" aria-label="Side">
            <SideToggle active={side === "SUPPORT"} tone="good" onClick={() => setSide("SUPPORT")}>Support</SideToggle>
            <SideToggle active={side === "OPPOSE"} tone="bad" onClick={() => setSide("OPPOSE")}>Oppose</SideToggle>
          </div>
        </div>
        <textarea
          value={body} onChange={(e) => setBody(e.target.value)} rows={3} maxLength={2000}
          placeholder={side === "SUPPORT" ? `Why should someone vote for ${candidateName}? Cite a source.` : `Why should someone NOT vote for ${candidateName}? Cite a source.`}
          className="w-full rounded-2xl border border-border bg-page p-3 text-sm placeholder:text-muted/60 focus:bg-white focus:outline-none focus:ring-2 focus:ring-accent/30"
          aria-label="Your argument"
        />
        <div className="mt-1 flex justify-end text-[11px] text-muted">{body.length}/2000</div>

        <label className="mt-2 block">
          <span className="text-[11px] font-medium uppercase tracking-wide text-muted">Source link (recommended)</span>
          <input
            type="url" inputMode="url" value={citation} onChange={(e) => setCitation(e.target.value)}
            placeholder="https://… (voting record, news report, candidate's own site)"
            className={"mt-1 w-full rounded-2xl border bg-page px-3 py-2 text-sm placeholder:text-muted/60 focus:bg-white focus:outline-none focus:ring-2 focus:ring-accent/30 " + (citationInvalid ? "border-bad" : "border-border")}
          />
        </label>

        {/* Media attachment — a link, embedded inline */}
        {!showMedia ? (
          <button type="button" onClick={() => setShowMedia(true)} className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-accent hover:underline">
            <Icon name="video" size={14} /> Attach a video, audio clip, or image
          </button>
        ) : (
          <div className="mt-3 rounded-2xl border border-border bg-page p-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium uppercase tracking-wide text-muted">Media attachment</span>
              <button type="button" onClick={() => { setShowMedia(false); setMediaUrl(""); setVideo(null); }} className="text-[11px] text-muted hover:text-ink">Remove</button>
            </div>
            <label className="my-3 block text-xs font-medium">Upload a video · MP4 or WebM, up to 8 MiB
              <input type="file" accept="video/mp4,video/webm,.mp4,.webm" disabled={!!mediaUrl || submitting}
                onChange={e => setVideo(e.target.files?.[0] ?? null)}
                className="mt-1 block w-full text-xs" />
            </label>
            <input
              disabled={!!video || submitting}
              type="url" inputMode="url" value={mediaUrl} onChange={(e) => setMediaUrl(e.target.value)}
              placeholder="YouTube or Vimeo link, or a direct https .mp4 / .mp3 / .jpg"
              className={"mt-1 w-full rounded-2xl border bg-white px-3 py-2 text-sm placeholder:text-muted/60 focus:outline-none focus:ring-2 focus:ring-accent/30 " + (mediaInvalid ? "border-bad" : "border-border")}
              aria-label="Media link"
            />
            <p className="mt-1 text-[11px] text-muted">
              For longer clips, paste a YouTube or Vimeo link. A moderator reviews the attachment together with your text.
              {mediaInvalid && <span className="ml-1 text-bad">We can&apos;t embed that link.</span>}
            </p>
            {media && (
              <div className="mt-2">
                <MediaEmbed kind={media.kind} url={media.url} compact />
              </div>
            )}
          </div>
        )}

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] text-muted">
            Every post goes to moderation. Takedowns need two moderators of different political leans.{" "}
            <Link href="/about" className="underline">How it works</Link>
          </span>
          <button type="submit" disabled={submitting || tooShort || mediaInvalid || citationInvalid} className="ivBtnPrimary disabled:opacity-50">
            <Icon name="send" size={16} /> {submitting ? "Posting…" : side === "SUPPORT" ? "Post in support" : "Post in opposition"}
          </button>
        </div>
        {msg && (
          <p className={"mt-2 text-xs " + (msg.tone === "ok" ? "text-good" : "text-bad")} role="status">{msg.text}</p>
        )}
      </form>
    </div>
  );
}

function sharePct(a: number, b: number): number {
  const total = a + b;
  return total === 0 ? 0 : Math.round((a / total) * 100);
}

function isHttpsUrl(s: string): boolean {
  try { return new URL(s.trim()).protocol === "https:"; } catch { return false; }
}

function SideColumn({
  title, side, items, onVoted,
}: {
  title: string;
  side: Side;
  items: SubmissionView[];
  onVoted: (id: string, side: Side, patch: Pick<SubmissionView, "upvotes" | "downvotes" | "myVote">) => void;
}) {
  const good = side === "SUPPORT";
  return (
    <div>
      <div className={`mb-2 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold ${good ? "bg-good/10 text-good" : "bg-bad/10 text-bad"}`}>
        <Icon name={good ? "thumbs-up" : "thumbs-down"} size={12} />
        {title}
      </div>
      {items.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border p-3 text-xs text-muted">
          No approved arguments {good ? "in support" : "in opposition"} yet. Be the first — text or video.
        </p>
      ) : (
        <ul className="space-y-2">
          {items.map((s) => <ArgumentCard key={s.id} s={s} side={side} onVoted={onVoted} />)}
        </ul>
      )}
    </div>
  );
}

function ArgumentCard({
  s, side, onVoted,
}: {
  s: SubmissionView;
  side: Side;
  onVoted: (id: string, side: Side, patch: Pick<SubmissionView, "upvotes" | "downvotes" | "myVote">) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function vote(value: 1 | -1) {
    if (busy) return;
    setBusy(true); setErr(null);
    try {
      const res = s.myVote === value ? await api.retractVote(s.id) : await api.voteOnSubmission(s.id, value);
      onVoted(s.id, side, { upvotes: res.upvotes, downvotes: res.downvotes, myVote: res.myVote });
    } catch (e) {
      const text = e instanceof Error ? e.message : "Vote failed.";
      setErr(/401|403/.test(text) ? "Sign in to vote." : "Vote failed — try again.");
    } finally { setBusy(false); }
  }

  const posted = new Date(s.createdAt).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  return (
    <li className="ivCard p-3 text-sm">
      {s.mediaUrl && s.mediaKind && (
        <div className="mb-2">
          <MediaEmbed kind={s.mediaKind} url={s.mediaUrl} />
        </div>
      )}
      <p className="whitespace-pre-line">{s.body}</p>
      {s.citations.length > 0 && (
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {s.citations.map((c, i) => (
            <a key={c} href={c} target="_blank" rel="noreferrer noopener"
               className="inline-flex items-center gap-1 rounded-full bg-page px-2 py-0.5 text-[11px] font-medium text-accent hover:bg-accentSoft">
              [{i + 1}] {safeHost(c)}
            </a>
          ))}
        </div>
      )}
      <div className="mt-2 flex items-center gap-1.5 text-[11px] text-muted">
        <VoteButton active={s.myVote === 1} disabled={busy} onClick={() => vote(1)} label="Helpful" icon="thumbs-up" count={s.upvotes} />
        <VoteButton active={s.myVote === -1} disabled={busy} onClick={() => vote(-1)} label="Not helpful" icon="thumbs-down" count={s.downvotes} />
        <span className="ml-auto">{posted}</span>
      </div>
      {err && <p className="mt-1 text-[11px] text-bad">{err}</p>}
    </li>
  );
}

function VoteButton({
  active, disabled, onClick, label, icon, count,
}: { active: boolean; disabled: boolean; onClick: () => void; label: string; icon: "thumbs-up" | "thumbs-down"; count: number }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active}
      aria-label={`${label} (${count})`}
      className={
        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 transition " +
        (active ? "border-accent bg-accentSoft text-accent" : "border-border bg-page text-muted hover:text-ink") +
        (disabled ? " opacity-60" : "")
      }
    >
      <Icon name={icon} size={12} /> {count}
    </button>
  );
}

function safeHost(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return "source"; }
}

function SideToggle({ active, tone, onClick, children }: { active: boolean; tone: "good" | "bad"; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" role="radio" aria-checked={active} onClick={onClick}
      className={"rounded-full px-3 py-1 text-xs font-medium transition " + (active ? (tone === "good" ? "bg-good text-white" : "bg-bad text-white") : "text-muted hover:text-ink")}>
      {children}
    </button>
  );
}
