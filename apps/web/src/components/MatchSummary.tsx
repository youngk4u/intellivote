import type { TopicScoreBreakdown } from "@iv/types";
import { Icon } from "./Icon";
import { MatchBadge } from "./MatchBadge";

/**
 * Plain-English alignment summary. Reads off the per-topic breakdown:
 *
 *   - "Strong agreement" = agreement ≥ 0.85 (close stances)
 *   - "Strong disagreement" = agreement ≤ 0.30
 *   - everything else is "mixed"
 *
 * Sentences are weight-aware: only mentions topics the user actually cared about.
 * Built deterministically — no LLM needed. Designed so undecided voters get a
 * one-look takeaway before they read anything else.
 */
export function MatchSummary({
  score,
  perTopic,
  candidateName,
}: {
  score: number;
  perTopic: TopicScoreBreakdown[];
  candidateName: string;
}) {
  // Only consider topics the user actually weighted at all.
  const sorted = [...perTopic].filter((t) => t.userWeight > 0)
    .sort((a, b) => b.userWeight - a.userWeight);

  const aligned = sorted.filter((t) => t.agreement >= 0.85).slice(0, 3);
  const opposed = sorted.filter((t) => t.agreement <= 0.30).slice(0, 3);
  const mixed   = sorted.filter((t) => t.agreement > 0.30 && t.agreement < 0.85).slice(0, 4);

  // Topics the user flagged as non-negotiable that this candidate violated.
  const dealbreakersViolated = sorted.filter((t) => t.dealbreakerViolated);

  const tier = score >= 75 ? "Strong match" : score >= 50 ? "Mixed match" : "Weak match";
  const headline =
    dealbreakersViolated.length > 0
      ? `Hard cap: ${candidateName} disagrees with you on ${joinList(dealbreakersViolated.map((t) => t.topicTitle))}, which you marked as non-negotiable.`
      : aligned.length > 0
        ? `You and ${candidateName} agree most on ${joinList(aligned.map((t) => t.topicTitle))}.`
        : opposed.length > 0
          ? `You and ${candidateName} differ most on ${joinList(opposed.map((t) => t.topicTitle))}.`
          : `You and ${candidateName} are mixed across the issues you weighted.`;

  return (
    <section className="ivCard p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-[11px] uppercase tracking-wide text-muted">Your match</div>
          <div className="mt-0.5 text-base font-semibold">{tier}</div>
        </div>
        <MatchBadge score={score} size="lg" />
      </div>

      <p className="mt-3 text-sm leading-relaxed text-ink/85">{headline}</p>

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {aligned.length > 0 && (
          <Block tone="good" icon="thumbs-up" title="Where you align">
            {aligned.map((t) => (
              <li key={t.topicId}>
                <span className="font-medium">{t.topicTitle}</span>
                <span className="text-muted"> — {Math.round(t.agreement * 100)}% agree</span>
              </li>
            ))}
          </Block>
        )}
        {opposed.length > 0 && (
          <Block tone="bad" icon="thumbs-down" title="Where you differ">
            {opposed.map((t) => (
              <li key={t.topicId}>
                <span className="font-medium">{t.topicTitle}</span>
                <span className="text-muted"> — {Math.round(t.agreement * 100)}% agree</span>
              </li>
            ))}
          </Block>
        )}
      </div>

      {mixed.length > 0 && (aligned.length > 0 || opposed.length > 0) && (
        <details className="mt-3">
          <summary className="cursor-pointer text-xs font-medium text-accent">
            Mixed on {mixed.length} more topic{mixed.length === 1 ? "" : "s"}
          </summary>
          <ul className="mt-1 space-y-0.5 text-xs text-muted">
            {mixed.map((t) => (
              <li key={t.topicId}>
                {t.topicTitle} — {Math.round(t.agreement * 100)}%
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

function Block({
  tone, icon, title, children,
}: {
  tone: "good" | "bad";
  icon: "thumbs-up" | "thumbs-down";
  title: string;
  children: React.ReactNode;
}) {
  const head = tone === "good" ? "bg-good/10 text-good" : "bg-bad/10 text-bad";
  return (
    <div>
      <div className={`mb-1 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold ${head}`}>
        <Icon name={icon} size={12} /> {title}
      </div>
      <ul className="space-y-0.5 text-sm">{children}</ul>
    </div>
  );
}

function joinList(items: string[]): string {
  if (items.length === 0) return "";
  if (items.length === 1) return items[0]!;
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(", ")}, and ${items[items.length - 1]}`;
}
