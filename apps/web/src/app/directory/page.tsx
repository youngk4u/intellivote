import Link from "next/link";
import { US_JURISDICTIONS } from "@iv/types";
import { api } from "@/lib/api";
import { CandidateAvatar } from "@/components/CandidateAvatar";
import { Icon } from "@/components/Icon";

export const dynamic = "force-dynamic";
type Query = Record<string, string | string[] | undefined>;

export default async function Directory({ searchParams }: { searchParams: Query }) {
  const get = (key: string) => typeof searchParams[key] === "string" ? String(searchParams[key]) : "";
  const query = get("q").trim().slice(0,120);
  const state = Object.hasOwn(US_JURISDICTIONS, get("state")) ? get("state") : "";
  const level = ["FEDERAL","STATE","LOCAL"].includes(get("level")) ? get("level") : "";
  const period = get("period") === "past" ? "past" : "upcoming";
  const params = new URLSearchParams({ period });
  if (query) params.set("q", query);
  if (state) params.set("state", state);
  if (level) params.set("level", level);
  if (/^[1-9]\d{0,4}$/.test(get("page"))) params.set("page", get("page"));
  const data = await api.searchDirectory(params).catch(() => null);
  function href(overrides: Record<string,string>) {
    const next = new URLSearchParams(params);
    next.delete("page");
    for (const [k,v] of Object.entries(overrides)) next.set(k,v);
    return `/directory?${next}`;
  }

  return <div className="space-y-5">
    <header className="ivMast"><p className="ivKicker">United States · Election guide</p>
      <h1 className="ivTitle">Candidate directory</h1>
      <p>Explore federal, state, and local candidacies in the records Intellivote has collected.</p>
    </header>
    <form action="/directory" className="ivCard grid gap-3 p-5 sm:grid-cols-2">
      <label className="ivField sm:col-span-2">Candidate, office, or district
        <input name="q" type="search" maxLength={120} defaultValue={query} placeholder="Search by name or office" />
      </label>
      <label className="ivField">State or territory<select name="state" defaultValue={state}><option value="">Nationwide</option>
        {Object.entries(US_JURISDICTIONS).map(([code,name]) => <option key={code} value={code}>{name}</option>)}</select></label>
      <label className="ivField">Office level<select name="level" defaultValue={level}><option value="">All offices</option>
        <option value="FEDERAL">Federal</option><option value="STATE">State</option><option value="LOCAL">Local</option></select></label>
      <input type="hidden" name="period" value={period}/><div className="flex items-center gap-4"><button className="ivBtnPrimary"><Icon name="search" size={16}/>Search</button>
      {(state || level || query) && <Link href={`/directory?period=${period}`} className="text-sm text-accent underline">Clear filters</Link>}</div>
    </form>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <nav aria-label="Election period" className="flex gap-2">{(["upcoming","past"] as const).map(p =>
        <Link aria-current={period === p ? "page" : undefined} className={period === p ? "ivBtnPrimary" : "ivBtnGhost"} key={p} href={href({period:p})}>{p === "past" ? "Election archive" : "Upcoming"}</Link>)}</nav>
      {data && <span className="text-sm text-muted">{data.total.toLocaleString()} candidacies</span>}
    </div>
    {data?.candidates.length ? <><ul className="grid gap-3 sm:grid-cols-2">{data.candidates.map(c => <li key={c.id} className="ivCard p-4">
      <p className="ivKicker">{c.race.election.level} · {c.id.startsWith("fec:") ? `${c.race.election.date.slice(0,4)} filing cycle` : c.race.election.date.slice(0,10)}</p>
      <div className="my-3 flex items-center gap-3"><CandidateAvatar fullName={c.fullName} photoUrl={c.photoUrl} className="h-11 w-11 rounded-full bg-accentSoft"/>
        <div><Link className="font-semibold text-ink hover:underline" href={`/candidate/${encodeURIComponent(c.id)}`}>{c.fullName}</Link>
        <p className="text-xs capitalize text-muted">{c.party.toLowerCase()}</p></div></div>
      <Link href={`/race/${encodeURIComponent(c.race.id)}`} className="text-sm text-accent underline">{c.race.office} {c.race.district}</Link>
      {c.id.startsWith("fec:") && <p className="mt-2 text-xs text-muted">Federal campaign filing</p>}
    </li>)}</ul>
      <nav aria-label="Search pages" className="flex items-center justify-center gap-4">
        {data.page > 1 && <Link className="ivBtnGhost" href={href({page:String(data.page-1)})}>Previous</Link>}
        <span className="text-sm">Page {data.page} of {Math.ceil(data.total/data.pageSize)}</span>
        {data.page*data.pageSize < data.total && <Link className="ivBtnGhost" href={href({page:String(data.page+1)})}>Next</Link>}
      </nav></> : <section className="ivCard p-6"><h2 className="font-semibold">{data ? "No candidacies match these filters" : "Candidate records are temporarily unavailable"}</h2>
      <p className="mt-1 text-sm text-muted">{data ? "Coverage varies by election and office. You can check the official directories below." : "You can still look up federal filings and state election offices below."}</p></section>}
    <section className="border-t border-border pt-4"><h2 className="text-base font-semibold">Official directories</h2><p className="mt-1 text-sm text-muted">Check campaign filings with the FEC. Confirm your ballot with your election office.</p>
      <div className="mt-3 flex flex-wrap gap-4 text-sm text-accent underline"><a href="https://www.fec.gov/data/browse-data/?tab=candidates">Federal candidate filings ↗</a>
      <a href="https://www.usa.gov/state-election-office">State and local election offices ↗</a></div></section>
  </div>;
}
