/**
 * State-by-state election dates and deadlines — November 3, 2026 general election.
 *
 * Every state + DC is covered. Dates were derived from each state's published
 * rule ("15 days before Election Day", "the fourth Saturday before", …) as
 * compiled by vote.org, and computed against Election Day = 2026-11-03.
 * Weekend/holiday roll-forward rules are applied only where the state's rule
 * says so.
 *
 *   Sources (retrieved 2026-10-02):
 *     https://www.vote.org/voter-registration-deadlines/
 *     https://www.vote.org/absentee-ballot-deadlines/
 *     https://www.vote.org/early-voting-calendar/
 *
 * IMPORTANT: deadlines can be moved by courts and legislatures right up to
 * the election. The UI always shows a "verify on the official site" link
 * (`officialSourceUrl`) next to every date, and nothing in this file is
 * presented to users as authoritative. Re-review before every cycle:
 * bump `LAST_REVIEWED` when you do.
 *
 * Multi-election aware: each state has a list of elections and
 * `getStateDeadlines` returns the next one relative to today.
 */

export const LAST_REVIEWED = "2026-10-02";

export type ElectionType = "primary" | "general" | "special" | "runoff" | "other";

export interface RegistrationWindow {
  /** Last day to register online (null = state has no online registration). */
  online: string | null;
  /** Last day for a mailed registration (postmark or receipt — see note). */
  byMail: string | null;
  /** Last day to register in person BEFORE Election Day (excludes same-day registration). */
  inPerson: string | null;
  /** Same-day registration available on Election Day and/or during early voting. */
  sameDay: boolean;
  note?: string;
}

export interface MailBallotRules {
  /** State mails every registered voter a ballot automatically. */
  allMail: boolean;
  /** Last day to apply for a ballot to be MAILED to you (null when no request is needed). */
  requestBy: string | null;
  /** When the voted ballot must be back, in the state's own words. */
  returnBy: string;
  note?: string;
}

export interface EarlyVotingWindow {
  /** First day of in-person early voting (or in-person absentee), null = none. */
  starts: string | null;
  /** Last day of in-person early voting. */
  ends: string | null;
  note?: string;
}

export interface StateDeadlines {
  state: string;            // 2-letter code
  electionName: string;     // human-readable
  electionType: ElectionType;
  electionDay: string;      // ISO date
  /**
   * Headline registration deadline: the LAST day you can still register by
   * any method before Election Day (same-day registration is flagged
   * separately in `registration.sameDay`).
   */
  voterRegistrationDeadline: string;
  /** Headline mail-ballot request deadline; null for all-mail states. */
  mailBallotRequestDeadline: string | null;
  /** Headline early-voting start; null for states without early in-person voting. */
  earlyVotingStart: string | null;
  officialSourceUrl: string;
  registration: RegistrationWindow;
  mailBallot: MailBallotRules;
  earlyVoting: EarlyVotingWindow;
  lastReviewed: string;
}

type ElectionRecord = Omit<StateDeadlines, "state" | "officialSourceUrl" | "lastReviewed">;

const GENERAL_DAY = "2026-11-03";

/** Build a general-election record with the three headline fields derived from the detail. */
function general(
  name: string,
  registration: RegistrationWindow,
  mailBallot: MailBallotRules,
  earlyVoting: EarlyVotingWindow,
): ElectionRecord {
  const regDates = [registration.online, registration.byMail, registration.inPerson].filter(
    (x): x is string => !!x,
  );
  return {
    electionName: name,
    electionType: "general",
    electionDay: GENERAL_DAY,
    // Latest pre-Election-Day route. States with no registration at all (ND)
    // or Election-Day-only routes fall back to Election Day itself.
    voterRegistrationDeadline: regDates.length ? regDates.sort().at(-1)! : GENERAL_DAY,
    mailBallotRequestDeadline: mailBallot.requestBy,
    earlyVotingStart: earlyVoting.starts,
    registration,
    mailBallot,
    earlyVoting,
  };
}

// Shorthand constructors keep the table below readable.
const reg = (
  online: string | null,
  byMail: string | null,
  inPerson: string | null,
  sameDay: boolean,
  note?: string,
): RegistrationWindow => ({ online, byMail, inPerson, sameDay, ...(note ? { note } : {}) });
const mail = (requestBy: string | null, returnBy: string, note?: string): MailBallotRules =>
  ({ allMail: false, requestBy, returnBy, ...(note ? { note } : {}) });
const allMail = (returnBy: string, note?: string, requestBy: string | null = null): MailBallotRules =>
  ({ allMail: true, requestBy, returnBy, ...(note ? { note } : {}) });
const early = (starts: string | null, ends: string | null, note?: string): EarlyVotingWindow =>
  ({ starts, ends, ...(note ? { note } : {}) });

/**
 * Election Day 2026-11-03 is a Tuesday. Handy offsets used below:
 *   5d→10-29  7d→10-27  8d→10-26  10d→10-24(Sat)  11d→10-23  12d→10-22
 *   14d→10-20 15d→10-19 16d→10-18(Sun) 18d→10-16  20d→10-14  21d→10-13
 *   25d→10-09 28d→10-06 29d→10-05 30d→10-04(Sun → next business day 10-05)
 */
const GENERAL_2026: Record<string, ElectionRecord> = {
  AL: general("Alabama General Election",
    reg("2026-10-19", "2026-10-19", "2026-10-19", false, "15 days before Election Day (mail: postmarked)."),
    mail("2026-10-27", "Received by noon on Election Day (mail) or 5 p.m. the day before (hand-delivered).", "In-person applications accepted through Oct 29."),
    early(null, null, "Alabama has no early in-person voting.")),
  AK: general("Alaska General Election",
    reg("2026-10-04", "2026-10-04", "2026-10-04", false, "30 days before Election Day (mail: postmarked)."),
    mail("2026-10-24", "Postmarked by Election Day; received within 10 days (15 if mailed from outside the U.S.)."),
    early("2026-10-19", "2026-11-03", "Hours vary by location; many sites open through Election Day.")),
  AZ: general("Arizona General Election",
    reg("2026-10-05", "2026-10-05", "2026-10-05", false, "29 days before Election Day (mail: postmarked, received by 7 p.m. on Election Day)."),
    mail("2026-10-23", "Received by 7 p.m. on Election Day.", "Requests due by 5 p.m."),
    early("2026-10-07", "2026-10-30", "Some counties stay open through the day before Election Day.")),
  AR: general("Arkansas General Election",
    reg(null, "2026-10-05", "2026-10-05", false, "30 days before Election Day; rolls to the next business day because Oct 4 is a Sunday. No online registration."),
    mail("2026-10-27", "Received by 7:30 p.m. on Election Day.", "In-person applications accepted through Oct 30."),
    early("2026-10-19", "2026-11-02")),
  CA: general("California General Election",
    reg("2026-10-19", "2026-10-19", "2026-10-19", true, "15 days before Election Day. After that, same-day (conditional) registration is available at any county elections office or vote center through Election Day."),
    allMail("Postmarked by Election Day and received within 7 days.", "Every active registered voter is mailed a ballot starting Oct 5. Request one by Oct 27 only if you need it sent to a different address.", "2026-10-27"),
    early("2026-10-05", "2026-11-02", "Ballots go out Oct 5; in-person vote centers open at least 10 days before Election Day in most counties (varies by county).")),
  CO: general("Colorado General Election",
    reg("2026-10-26", "2026-10-26", "2026-11-03", true, "Online/mail by 8 days before Election Day; in person through Election Day."),
    allMail("Received by 7 p.m. on Election Day.", "Ballots are mailed to all active voters starting around Oct 12–16."),
    early("2026-10-19", "2026-11-03", "In-person voter service centers open 15 days before Election Day.")),
  CT: general("Connecticut General Election",
    reg("2026-10-16", "2026-10-16", "2026-10-16", true, "Received 18 days before Election Day; same-day registration available during early voting and on Election Day."),
    mail("2026-11-02", "Received by close of polls on Election Day (mail or designee); the day before if returned in person."),
    early("2026-10-19", "2026-11-01")),
  DE: general("Delaware General Election",
    reg("2026-10-10", "2026-10-10", "2026-10-10", false, "The fourth Saturday before Election Day (mail: postmarked)."),
    mail("2026-10-30", "Received by 8 p.m. on Election Day.", "In-person applications accepted until noon on Nov 2."),
    early("2026-10-24", "2026-11-01")),
  DC: general("District of Columbia General Election",
    reg("2026-10-13", "2026-10-13", "2026-10-21", true, "Online/mail received 21 days before Election Day; in person through the day before early voting starts, plus same-day registration during early voting and on Election Day."),
    allMail("Postmarked by Election Day and received within 10 days.", "Every registered voter is mailed a ballot. Request one by Oct 19 only if you need it sent elsewhere.", "2026-10-19"),
    early("2026-10-22", null, "Up to 12 days before Election Day; exact window set by the DC Board of Elections.")),
  FL: general("Florida General Election",
    reg("2026-10-05", "2026-10-05", "2026-10-05", false, "29 days before Election Day (mail: received or postmarked)."),
    mail("2026-10-22", "Received by 7 p.m. on Election Day.", "Requests due by 5 p.m."),
    early("2026-10-24", "2026-10-31", "Counties must offer at least Oct 24 – Oct 31; many open earlier and later.")),
  GA: general("Georgia General Election",
    reg("2026-10-05", "2026-10-05", "2026-10-05", false, "The fifth Monday before Election Day (mail: postmarked)."),
    mail("2026-10-23", "Received by close of polls on Election Day."),
    early("2026-10-12", "2026-10-30")),
  HI: general("Hawaii General Election",
    reg("2026-11-03", "2026-10-26", "2026-11-03", true, "Online and in person through Election Day; register by Oct 24 to avoid a provisional ballot. Mail: postmarked 10 days before (rolls to Mon Oct 26)."),
    allMail("Received by 7 p.m. on Election Day.", "Every registered voter is mailed a ballot (about 18 days before)."),
    early("2026-10-20", "2026-11-03", "Voter service centers open 10 business days before Election Day.")),
  ID: general("Idaho General Election",
    reg("2026-10-23", "2026-10-23", "2026-10-23", true, "11 days before Election Day (mail: received by 5 p.m.); same-day registration during early voting and on Election Day."),
    mail("2026-10-23", "Received by 8 p.m. on Election Day.", "Mail/online requests by 5 p.m.; in-person requests accepted through Oct 30."),
    early("2026-10-19", "2026-10-30", "Not offered in every county; ends 5 p.m. the Friday before.")),
  IL: general("Illinois General Election",
    reg("2026-10-18", "2026-10-06", "2026-10-06", true, "Online received 16 days before; mail postmarked / in person 28 days before. Grace-period registration continues in person through Election Day."),
    mail("2026-10-29", "Postmarked by Election Day and received within 14 days.", "In-person requests accepted through Nov 2."),
    early("2026-09-24", "2026-11-02")),
  IN: general("Indiana General Election",
    reg("2026-10-05", "2026-10-05", "2026-10-05", false, "29 days before Election Day (mail: postmarked; in person: by close of business)."),
    mail("2026-10-22", "Received by 6 p.m. on Election Day."),
    early("2026-10-06", "2026-11-02")),
  IA: general("Iowa General Election",
    reg("2026-10-19", "2026-10-19", "2026-10-19", true, "15 days before Election Day (mail: postmarked); same-day registration during early voting and on Election Day."),
    mail("2026-10-19", "Received by 8 p.m. on Election Day.", "In-person absentee voting at the county auditor runs through Nov 2."),
    early("2026-10-14", "2026-11-02", "In-person absentee voting.")),
  KS: general("Kansas General Election",
    reg("2026-10-13", "2026-10-13", "2026-10-13", false, "21 days before Election Day (mail: postmarked)."),
    mail("2026-10-27", "Postmarked by Election Day; return by close of polls to be safe (receipt window set by court order)."),
    early("2026-10-14", "2026-11-02", "Counties may start up to 20 days before, no later than one week before.")),
  KY: general("Kentucky General Election",
    reg("2026-10-05", "2026-10-05", "2026-10-05", false, "29 days before Election Day (mail: postmarked)."),
    mail("2026-10-20", "Received by 6 p.m. on Election Day.", "Online portal only; closes 11:59 p.m."),
    early("2026-10-29", "2026-10-31", "Three days of no-excuse in-person early voting (Thu–Sat).")),
  LA: general("Louisiana General Election",
    reg("2026-10-14", "2026-10-04", "2026-10-04", false, "Online 20 days before; mail (postmarked) and in person 30 days before."),
    mail("2026-10-30", "Received by 4:30 p.m. the day before Election Day (8 p.m. Election Day for military/overseas).", "Requests due by 4:30 p.m."),
    early("2026-10-20", "2026-10-27")),
  ME: general("Maine General Election",
    reg("2026-10-13", "2026-10-13", "2026-11-03", true, "Online/mail received 21 days before; in person through Election Day at your town office or polling place."),
    mail("2026-10-29", "Received by 8 p.m. on Election Day.", "Requests due 3 business days before Election Day."),
    early("2026-10-04", "2026-10-29", "In-person absentee voting at your town office.")),
  MD: general("Maryland General Election",
    reg("2026-10-13", "2026-10-13", "2026-10-13", true, "21 days before Election Day (mail: postmarked); same-day registration with proof of address during early voting and on Election Day."),
    mail("2026-10-27", "Postmarked by Election Day and received by 10 a.m. on the 10th day after.", "In-person requests accepted through Election Day."),
    early("2026-10-22", "2026-10-29")),
  MA: general("Massachusetts General Election",
    reg("2026-10-24", "2026-10-24", "2026-10-24", false, "10 days before Election Day (mail: postmarked)."),
    mail("2026-10-27", "Received by close of polls on Election Day.", "Requests due by 5 p.m., 5 business days before."),
    early("2026-10-17", "2026-10-30")),
  MI: general("Michigan General Election",
    reg("2026-10-19", "2026-10-19", "2026-11-03", true, "Online/mail 15 days before (mail: postmarked); in person at your city/township clerk through 8 p.m. on Election Day."),
    mail("2026-10-30", "Received by 8 p.m. on Election Day.", "Mail/online requests by 5 p.m. Fri Oct 30; in person until 4 p.m. Nov 2."),
    early("2026-10-24", "2026-11-01", "Nine days of early voting statewide; some communities open earlier.")),
  MN: general("Minnesota General Election",
    reg("2026-10-13", "2026-10-13", "2026-11-03", true, "Online by 11:59 p.m. / mail received 21 days before; in person through Election Day."),
    mail("2026-11-02", "Received by Election Day (mail/drop box) or 8 p.m. if returned in person.", "Apply by Oct 27 to allow mailing time."),
    early("2026-09-18", "2026-11-02", "In-person absentee voting.")),
  MS: general("Mississippi General Election",
    reg(null, "2026-10-05", "2026-10-05", false, "30 days before Election Day; rolls to the next business day because Oct 4 is a Sunday. No online registration."),
    mail("2026-10-27", "Postmarked by Election Day and received within 5 business days.", "No statutory deadline; apply by Oct 27 to allow mailing time. Excuse required."),
    early("2026-09-19", "2026-10-31", "No early voting; in-person absentee voting at the circuit clerk ends at noon Oct 31.")),
  MO: general("Missouri General Election",
    reg("2026-10-07", "2026-10-07", "2026-10-07", false, "The fourth Wednesday before Election Day (mail: postmarked; in person: by close of business)."),
    mail("2026-10-21", "Received by close of polls on Election Day.", "Requests due by 5 p.m.; in-person requests accepted through Nov 2."),
    early("2026-10-20", "2026-11-02")),
  MT: general("Montana General Election",
    reg(null, "2026-10-04", "2026-11-02", false, "Mail: postmarked 30 days before and received 27 days before. Late registration in person at the county election office until noon the day before Election Day. Confirm Election Day registration with your county. No online registration."),
    mail("2026-11-02", "Received by 8 p.m. on Election Day.", "Requests due by noon."),
    early("2026-10-05", "2026-11-02", "In-person absentee voting; ends at noon Nov 2.")),
  NE: general("Nebraska General Election",
    reg("2026-10-16", "2026-10-16", "2026-10-23", false, "Online/mail 18 days before (mail: postmarked); in person 11 days before."),
    mail("2026-10-23", "Received by close of polls on Election Day."),
    early("2026-10-05", "2026-11-02", "In-person early voting at the county election office.")),
  NV: general("Nevada General Election",
    reg("2026-10-29", "2026-10-06", "2026-10-06", true, "Online 5 days before; mail (postmarked) / in person 28 days before; same-day registration during early voting and on Election Day."),
    allMail("Postmarked by Election Day and received by 5 p.m. on the 4th day after.", "Every active registered voter is mailed a ballot unless they opted out."),
    early("2026-10-17", "2026-10-30")),
  NH: general("New Hampshire General Election",
    reg(null, "2026-10-21", "2026-11-03", true, "No online registration. Mail registration deadlines vary by town (6–13 days before). Register in person on Election Day at the polls, or earlier at your town clerk."),
    mail("2026-10-20", "Received by 5 p.m. on Election Day.", "No statutory deadline; apply by Oct 20 to allow mailing time. Excuse required."),
    early(null, null, "New Hampshire has no early in-person voting.")),
  NJ: general("New Jersey General Election",
    reg("2026-10-13", "2026-10-13", "2026-10-13", false, "21 days before Election Day (mail: postmarked)."),
    mail("2026-10-27", "Postmarked by 8 p.m. on Election Day and received within 6 days.", "In-person requests accepted until 3 p.m. Nov 2."),
    early("2026-10-24", "2026-11-01")),
  NM: general("New Mexico General Election",
    reg("2026-10-06", "2026-10-06", "2026-10-31", true, "Online/mail 28 days before (mail: postmarked); same-day registration at the county clerk through the Saturday before Election Day and at polling places on Election Day."),
    mail("2026-10-20", "Received by 7 p.m. on Election Day."),
    early("2026-10-06", "2026-10-31")),
  NY: general("New York General Election",
    reg("2026-10-24", "2026-10-24", "2026-10-24", false, "10 days before Election Day (mail: received)."),
    mail("2026-10-19", "Postmarked by Election Day and received within 7 days.", "In-person requests accepted through Nov 2."),
    early("2026-10-24", "2026-11-01")),
  NC: general("North Carolina General Election",
    reg("2026-10-09", "2026-10-09", "2026-10-31", true, "Online/mail 25 days before (mail: postmarked); same-day registration at early-voting sites only (through 3 p.m. Oct 31) — not on Election Day."),
    mail("2026-10-27", "Received by 7:30 p.m. on Election Day.", "Requests due by 5 p.m."),
    early("2026-10-15", "2026-10-31", "Ends 3 p.m. on the Saturday before Election Day.")),
  ND: general("North Dakota General Election",
    reg(null, null, null, false, "North Dakota has no voter registration — bring acceptable ID to the polls."),
    mail("2026-10-27", "Received by close of polls on Election Day (mail, drop box or county office — not at polling places).", "No statutory deadline; apply by Oct 27 to allow mailing time."),
    early("2026-10-19", "2026-11-02", "Start date varies by county (at least 15 days before).")),
  OH: general("Ohio General Election",
    reg("2026-10-05", "2026-10-05", "2026-10-05", false, "30 days before Election Day; rolls to Monday Oct 5 because Oct 4 is a Sunday (mail: postmarked)."),
    mail("2026-10-27", "Received by 7:30 p.m. on Election Day.", "Requests due by close of business."),
    early("2026-10-06", "2026-11-01", "Starts the day after the registration deadline; ends 5 p.m. Sunday Nov 1.")),
  OK: general("Oklahoma General Election",
    reg("2026-10-09", "2026-10-09", "2026-10-09", false, "25 days before Election Day (mail: received)."),
    mail("2026-10-19", "Received by 7 p.m. on Election Day (mail) or close of business the day before (hand-delivered).", "Requests due by 5 p.m. the third Monday before."),
    early("2026-10-28", "2026-10-31", "Wed–Sat before Election Day; ends 2 p.m. Saturday.")),
  OR: general("Oregon General Election",
    reg("2026-10-13", "2026-10-13", "2026-10-13", false, "21 days before Election Day (mail: postmarked)."),
    allMail("Postmarked by Election Day and received within 7 days.", "Ballots are mailed to every registered voter about 2–3 weeks before Election Day."),
    early(null, null, "Vote-by-mail state; ballots can be returned at any official drop box through 8 p.m. on Election Day.")),
  PA: general("Pennsylvania General Election",
    reg("2026-10-19", "2026-10-19", "2026-10-19", false, "Received 15 days before Election Day (all methods)."),
    mail("2026-10-27", "Received by 8 p.m. on Election Day.", "Requests due by 5 p.m."),
    early(null, null, "No early voting, but you can apply for and cast a mail ballot in person at your county election office through Oct 27.")),
  RI: general("Rhode Island General Election",
    reg("2026-10-04", "2026-10-04", "2026-10-04", false, "30 days before Election Day (mail: postmarked)."),
    mail("2026-10-13", "Received by 8 p.m. on Election Day.", "Requests due by 4 p.m., 21 days before."),
    early("2026-10-14", "2026-11-02")),
  SC: general("South Carolina General Election",
    reg("2026-10-04", "2026-10-05", "2026-10-04", false, "30 days before Election Day; the mail postmark deadline rolls to Monday Oct 5 because Oct 4 is a Sunday. Confirm in-person office hours."),
    mail("2026-10-23", "Received by 7 p.m. on Election Day.", "Requests due by 5 p.m."),
    early("2026-10-19", "2026-10-31")),
  SD: general("South Dakota General Election",
    reg(null, "2026-10-19", "2026-10-19", false, "15 days before Election Day (mail: received). No online registration."),
    mail("2026-11-02", "Received by Election Day.", "Apply by Oct 27 to allow mailing time."),
    early("2026-09-18", "2026-11-02", "In-person absentee voting; ends 5 p.m. Nov 2.")),
  TN: general("Tennessee General Election",
    reg("2026-10-05", "2026-10-05", "2026-10-05", false, "30 days before Election Day; rolls to Monday Oct 5 because Oct 4 is a Sunday (mail: postmarked)."),
    mail("2026-10-27", "Received by 7 p.m. on Election Day.", "Requests must be mailed, faxed or e-mailed (not in person). Excuse required."),
    early("2026-10-14", "2026-10-29")),
  TX: general("Texas General Election",
    reg(null, "2026-10-05", "2026-10-05", false, "30 days before Election Day; rolls to Monday Oct 5 because Oct 4 is a Sunday (mail: postmarked; in person: received). No online registration."),
    mail("2026-10-23", "Postmarked by 7 p.m. on Election Day and received by 5 p.m. the next day.", "Requests must be received, not just postmarked. Eligibility rules apply (65+, disability, absence, confinement)."),
    early("2026-10-19", "2026-10-30", "Starts Monday Oct 19 because the 17th day before (Oct 17) falls on a weekend.")),
  UT: general("Utah General Election",
    reg("2026-10-23", "2026-10-23", "2026-10-23", true, "Received by 5 p.m., 11 days before Election Day; same-day registration (provisional ballot) during early voting and on Election Day."),
    allMail("Received by 8 p.m. on Election Day (postmarked the day before for mail).", "Every active registered voter is mailed a ballot; request one only if it needs to go to a different address."),
    early("2026-10-20", "2026-10-30")),
  VT: general("Vermont General Election",
    reg("2026-11-03", "2026-11-03", "2026-11-03", true, "Register through Election Day (in person with proof of residence). Online/mail registrations on or just before Election Day may not be processed in time — register by Friday Oct 30 to be safe."),
    mail("2026-11-02", "Received by close of business the day before Election Day (mail) or Election Day (in person)."),
    early("2026-09-19", "2026-11-02", "Early/absentee voting at your town clerk's office.")),
  VA: general("Virginia General Election",
    reg("2026-10-23", "2026-10-23", "2026-10-23", true, "Online by 11:59 p.m. / mail postmarked / in person 11 days before; same-day registration (provisional ballot) during early voting and on Election Day."),
    mail("2026-10-23", "Postmarked by Election Day and received by noon on the 3rd day after.", "Mail/online requests by 5 p.m.; in-person requests accepted through Oct 31."),
    early("2026-09-18", "2026-10-31", "45 days before Election Day (begins Friday Sep 18 since the 45th day falls on a Saturday); ends 5 p.m. Saturday Oct 31.")),
  WA: general("Washington General Election",
    reg("2026-10-26", "2026-10-26", "2026-11-03", true, "Online/mail received 8 days before; in person through Election Day at a county elections office or voting center."),
    allMail("Postmarked by Election Day, or in a drop box by 8 p.m. on Election Day.", "Ballots are mailed to every registered voter 18 days before Election Day."),
    early("2026-10-16", "2026-11-02", "Ballots mailed Oct 16; voting centers open for in-person assistance.")),
  WV: general("West Virginia General Election",
    reg("2026-10-13", "2026-10-13", "2026-10-13", false, "21 days before Election Day (mail: postmarked)."),
    mail("2026-10-28", "Postmarked by Election Day and received within 5 days (the day after if unpostmarked)."),
    early("2026-10-21", "2026-10-31")),
  WI: general("Wisconsin General Election",
    reg("2026-10-14", "2026-10-14", "2026-10-30", true, "Online/mail 20 days before (mail: postmarked); in person at your clerk's office through Friday Oct 30; same-day registration at the polls on Election Day."),
    mail("2026-10-29", "Received by 8 p.m. on Election Day.", "Mail/online requests by 5 p.m.; in-person requests accepted through Sunday Nov 1."),
    early("2026-10-20", "2026-11-01", "In-person absentee voting at your municipal clerk; hours vary by municipality.")),
  WY: general("Wyoming General Election",
    reg(null, "2026-10-20", "2026-10-20", true, "Received 14 days before Election Day. After that you can register and vote absentee together at the county clerk, or register at the polls on Election Day. No online registration."),
    mail("2026-11-02", "Received by 7 p.m. on Election Day.", "Apply by Oct 27 to allow mailing time."),
    early("2026-10-06", "2026-11-02", "In-person absentee voting at the county clerk.")),
};

/**
 * Ordered list of elections per state. The first one whose electionDay is
 * >= today wins. If they've all passed, return the last one we know about
 * (caller can decide what to do). Add specials/runoffs here as they're
 * scheduled (e.g. a Georgia runoff on 2026-12-01 if no candidate clears 50%).
 */
const ELECTIONS_BY_STATE: Record<string, ElectionRecord[]> = Object.fromEntries(
  Object.entries(GENERAL_2026).map(([state, g]) => [state, [g]]),
);

const DEFAULT_GENERAL: ElectionRecord = general(
  "General Election",
  reg(null, null, null, false, "Unknown state — check vote.gov."),
  mail(null, "Check your state's rules."),
  early(null, null),
);

/** Official election-information site per state (the "verify" link in the UI). */
const OFFICIAL_SOURCE: Record<string, string> = {
  AL: "https://www.sos.alabama.gov/alabama-votes",
  AK: "https://www.elections.alaska.gov/",
  AZ: "https://azsos.gov/elections",
  AR: "https://www.sos.arkansas.gov/elections",
  CA: "https://www.sos.ca.gov/elections",
  CO: "https://www.sos.state.co.us/pubs/elections/",
  CT: "https://portal.ct.gov/sots/election-services/election-services-home",
  DE: "https://elections.delaware.gov/",
  DC: "https://www.dcboe.org/",
  FL: "https://dos.fl.gov/elections/",
  GA: "https://sos.ga.gov/elections-division-georgia-secretary-of-states-office",
  HI: "https://elections.hawaii.gov/",
  ID: "https://voteidaho.gov/",
  IL: "https://www.elections.il.gov/",
  IN: "https://www.in.gov/sos/elections/",
  IA: "https://sos.iowa.gov/elections/",
  KS: "https://sos.ks.gov/elections/",
  KY: "https://elect.ky.gov/",
  LA: "https://www.sos.la.gov/ElectionsAndVoting/",
  ME: "https://www.maine.gov/sos/cec/elec/",
  MD: "https://elections.maryland.gov/",
  MA: "https://www.sec.state.ma.us/divisions/elections/",
  MI: "https://www.michigan.gov/sos/elections",
  MN: "https://www.sos.state.mn.us/elections-voting/",
  MS: "https://www.sos.ms.gov/elections-voting",
  MO: "https://www.sos.mo.gov/elections",
  MT: "https://sosmt.gov/elections/",
  NE: "https://sos.nebraska.gov/elections",
  NV: "https://www.nvsos.gov/sos/elections",
  NH: "https://www.sos.nh.gov/elections",
  NJ: "https://www.nj.gov/state/elections/",
  NM: "https://www.sos.nm.gov/voting-and-elections/",
  NY: "https://elections.ny.gov/",
  NC: "https://www.ncsbe.gov/",
  ND: "https://vip.sos.nd.gov/",
  OH: "https://www.ohiosos.gov/elections/",
  OK: "https://oklahoma.gov/elections.html",
  OR: "https://sos.oregon.gov/voting-elections/",
  PA: "https://www.vote.pa.gov/",
  RI: "https://vote.sos.ri.gov/",
  SC: "https://scvotes.gov/",
  SD: "https://sdsos.gov/elections-voting/",
  TN: "https://sos.tn.gov/elections",
  TX: "https://www.votetexas.gov/",
  UT: "https://vote.utah.gov/",
  VT: "https://sos.vermont.gov/elections/",
  VA: "https://www.elections.virginia.gov/",
  WA: "https://www.sos.wa.gov/elections",
  WV: "https://sos.wv.gov/elections/",
  WI: "https://myvote.wi.gov/",
  WY: "https://sos.wyo.gov/Elections/",
};

export const KNOWN_STATES = Object.keys(GENERAL_2026).sort();

/** The nationwide federal general election — the fallback when we don't know the user's state. */
export function nationalElection(today: Date = new Date()): { electionName: string; electionType: ElectionType; electionDay: string } {
  const todayIso = today.toISOString().slice(0, 10);
  // After Nov 3, 2026 there is no next federal date in this file yet; keep
  // returning the last one so the UI can label it "past" rather than crash.
  void todayIso;
  return { electionName: "U.S. General Election", electionType: "general", electionDay: GENERAL_DAY };
}

function withState(code: string, e: ElectionRecord): StateDeadlines {
  return {
    state: code,
    ...e,
    officialSourceUrl: OFFICIAL_SOURCE[code] ?? "https://vote.gov/",
    lastReviewed: LAST_REVIEWED,
  };
}

/**
 * Return the next upcoming election's deadlines for the given state.
 * If every known election in that state has already passed, returns
 * the most recent one anyway so the UI can label it as "past" rather
 * than show nothing.
 */
export function getStateDeadlines(state: string, today: Date = new Date()): StateDeadlines {
  const code = state.toUpperCase();
  const list = ELECTIONS_BY_STATE[code] ?? [];
  const todayIso = today.toISOString().slice(0, 10);
  const upcoming = list
    .filter((e) => e.electionDay >= todayIso)
    .sort((a, b) => a.electionDay.localeCompare(b.electionDay));
  const chosen = upcoming[0] ?? list[list.length - 1] ?? DEFAULT_GENERAL;
  return withState(code, chosen);
}

/**
 * Return ALL known upcoming elections for a state — used by UIs that
 * want to render "next up + the one after."
 */
export function getStateElections(state: string, today: Date = new Date()): StateDeadlines[] {
  const code = state.toUpperCase();
  const list = ELECTIONS_BY_STATE[code] ?? [];
  const todayIso = today.toISOString().slice(0, 10);
  return list
    .filter((e) => e.electionDay >= todayIso)
    .sort((a, b) => a.electionDay.localeCompare(b.electionDay))
    .map((e) => withState(code, e));
}

/**
 * The next deadline that hasn't passed yet, across registration, mail
 * ballot request, early voting and Election Day — for "next up" banners.
 */
export function nextDeadline(
  d: StateDeadlines,
  today: Date = new Date(),
): { label: string; date: string } | null {
  const todayIso = today.toISOString().slice(0, 10);
  const items: { label: string; date: string | null }[] = [
    { label: "Register to vote", date: d.voterRegistrationDeadline },
    { label: d.mailBallot.allMail ? "Request a ballot at a different address" : "Request a mail ballot", date: d.mailBallotRequestDeadline },
    { label: "Early voting begins", date: d.earlyVotingStart },
    { label: "Election Day", date: d.electionDay },
  ];
  const upcoming = items
    .filter((i): i is { label: string; date: string } => !!i.date && i.date >= todayIso)
    .sort((a, b) => a.date.localeCompare(b.date));
  return upcoming[0] ?? null;
}

/**
 * Pull the state code out of an OCDID like:
 *   ocd-division/country:us/state:ca/place:demo_city → "CA"
 */
export function stateFromOcdId(ocdid: string | null | undefined): string | null {
  if (!ocdid) return null;
  const m = ocdid.match(/state:([a-z]{2})/i);
  return m ? m[1]!.toUpperCase() : null;
}
