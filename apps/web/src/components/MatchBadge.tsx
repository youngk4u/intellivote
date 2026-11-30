/**
 * Reusable match-score pill. Color ramps with the score so the user gets
 * an at-a-glance read.
 */
export function MatchBadge({ score, size = "md" }: { score: number; size?: "sm" | "md" | "lg" }) {
  const tier = score >= 75 ? "good" : score >= 50 ? "ok" : "low";
  const color =
    tier === "good" ? "bg-good/10 text-good" :
    tier === "ok"   ? "bg-amber-100 text-amber-700" :
                      "bg-bad/10 text-bad";
  const sizing =
    size === "lg" ? "text-2xl px-4 py-2" :
    size === "sm" ? "text-xs px-2 py-0.5" :
                    "text-base px-3 py-1";
  return (
    <span className={`inline-flex items-center justify-center rounded-full font-semibold ${color} ${sizing}`}>
      {Math.round(score)}<span className="ml-0.5 text-[0.65em] opacity-70">/100</span>
    </span>
  );
}
