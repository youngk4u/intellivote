import { Icon } from "./Icon";

/**
 * Always-correct deep links for voting logistics. We send users to
 * authoritative sources (vote.gov, NASS, USPS) so we never invent rules.
 */
const LINKS: { icon: Parameters<typeof Icon>[0]["name"]; label: string; href: string; sub: string }[] = [
  {
    icon: "checklist",
    label: "Register to vote",
    href: "https://vote.gov/",
    sub: "Federal entry point — finds your state's portal automatically.",
  },
  {
    icon: "map-pin",
    label: "Find your polling place",
    href: "https://www.nass.org/can-I-vote/find-your-polling-place",
    sub: "National Association of Secretaries of State lookup.",
  },
  {
    icon: "info",
    label: "What ID do I need?",
    href: "https://www.ncsl.org/elections-and-campaigns/voter-id",
    sub: "State-by-state voter-ID rules (NCSL).",
  },
  {
    icon: "send",
    label: "Request a mail ballot",
    href: "https://www.usa.gov/absentee-voting",
    sub: "USA.gov absentee & mail-ballot guide.",
  },
];

export function HowToVote() {
  return (
    <section className="ivCard p-5">
      <div className="flex items-start gap-3">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-accentSoft text-accent">
          <Icon name="vote" size={22} />
        </span>
        <div>
          <h2 className="text-lg font-semibold">Ready to vote?</h2>
          <p className="text-sm text-muted">Check your registration, find your polling place, learn what to bring.</p>
        </div>
      </div>

      <ul className="mt-4 grid gap-2 sm:grid-cols-2">
        {LINKS.map((l) => (
          <li key={l.href}>
            <a
              href={l.href}
              target="_blank"
              rel="noreferrer"
              className="flex h-full items-start gap-2 rounded-2xl border border-border bg-page p-3 hover:bg-white"
            >
              <Icon name={l.icon} size={18} className="mt-0.5 text-accent" />
              <div className="min-w-0">
                <div className="text-sm font-medium">{l.label}</div>
                <div className="text-[11px] text-muted">{l.sub}</div>
              </div>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
