import { Icon } from "./Icon";

interface Surprise {
  topicId: string;
  topicTitle: string;
  candidateStance: number;
  baselineStance: number;
  direction: "more-left" | "more-right";
  severity: "notable" | "strong";
}

export function SurprisesList({
  surprises,
  candidateName,
  party,
}: {
  surprises: Surprise[];
  candidateName: string;
  party: string;
}) {
  if (surprises.length === 0) return null;
  const partyLabel = party.charAt(0) + party.slice(1).toLowerCase();
  return (
    <section className="ivCard p-5">
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-amber-100 text-amber-700">
          <Icon name="bolt" size={18} />
        </span>
        <div className="flex-1">
          <h2 className="text-base font-semibold">Party comparison</h2>
          <p className="text-xs text-muted">
            These are editorial estimates of how {candidateName} compares with the {partyLabel} platform. Your personal match uses candidate positions only.
          </p>
        </div>
      </div>
      <ul className="mt-3 space-y-2">
        {surprises.map((s) => {
          const tag =
            s.direction === "more-left"
              ? "More left than party"
              : "More right than party";
          const tagColor =
            s.direction === "more-left"
              ? "bg-blue-100 text-blue-700"
              : "bg-rose-100 text-rose-700";
          return (
            <li key={s.topicId} className="rounded-2xl bg-page p-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-medium">{s.topicTitle}</span>
                <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${tagColor}`}>
                  {tag}
                  {s.severity === "strong" && " · strong"}
                </span>
              </div>
              <div className="mt-1 text-xs text-muted">
                Their stance: <span className="font-medium text-ink">{s.candidateStance.toFixed(1)}</span>
                {" · "}
                {partyLabel} estimate: <span className="font-medium text-ink">{s.baselineStance.toFixed(1)}</span>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
