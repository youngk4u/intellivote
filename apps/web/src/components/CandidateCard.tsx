import Link from "next/link";
import { Icon } from "./Icon";
import { MatchBadge } from "./MatchBadge";
import { CandidateAvatar } from "./CandidateAvatar";

interface Props {
  id: string;
  fullName: string;
  party: string;
  photoUrl?: string | null;
  currentTitle?: string | null;
  hometown?: string | null;
  keyIssues?: string[];
  matchScore?: number | null;
}

const PARTY_COLOR: Record<string, string> = {
  DEMOCRATIC: "bg-blue-100 text-blue-700",
  REPUBLICAN: "bg-rose-100 text-rose-700",
  INDEPENDENT: "bg-purple-100 text-purple-700",
  GREEN: "bg-emerald-100 text-emerald-700",
  LIBERTARIAN: "bg-amber-100 text-amber-700",
};

export function CandidateCard({ id, fullName, party, photoUrl, currentTitle, hometown, keyIssues = [], matchScore }: Props) {
  const partyClass = PARTY_COLOR[party] ?? "bg-slate-100 text-slate-700";
  return (
    <Link href={`/candidate/${encodeURIComponent(id)}`} className="block ivCard p-4 hover:shadow-pop transition">
      <div className="flex gap-3">
        <CandidateAvatar
          fullName={fullName}
          photoUrl={photoUrl}
          alt={`Portrait of ${fullName}`}
          className="h-14 w-14 rounded-full border bg-page object-cover"
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="truncate text-base font-semibold">{fullName}</div>
              <div className="mt-0.5 flex items-center gap-1.5">
                <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ${partyClass}`}>
                  {party.toLowerCase()}
                </span>
                {currentTitle && (
                  <span className="truncate text-xs text-muted">· {currentTitle}</span>
                )}
              </div>
            </div>
            {typeof matchScore === "number" && <MatchBadge score={matchScore} />}
          </div>

          {hometown && (
            <div className="mt-2 flex items-center gap-1 text-xs text-muted">
              <Icon name="map-pin" size={14} />
              <span>{hometown}</span>
            </div>
          )}

          {keyIssues.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1">
              {keyIssues.slice(0, 3).map((k) => (
                <span key={k} className="ivPillMuted">{k}</span>
              ))}
            </div>
          )}
        </div>
      </div>
    </Link>
  );
}
