import type { FastifyInstance } from "fastify";
import { getStateDeadlines, stateFromOcdId, nextDeadline, nationalElection, KNOWN_STATES, LAST_REVIEWED } from "../data/state-deadlines.js";
import { requireUser } from "../lib/auth.js";

/** Response shape: the state's deadlines plus the next upcoming one, for banners. */
function withNext(state: string) {
  const d = getStateDeadlines(state);
  return { ...d, next: nextDeadline(d) };
}

export async function deadlinesRoutes(app: FastifyInstance) {
  // Public: which states we have data for, and when it was last reviewed.
  app.get("/deadlines/states", async () => ({ states: KNOWN_STATES, lastReviewed: LAST_REVIEWED }));

  // Public: the nationwide election date, for visitors whose state we don't know yet.
  app.get("/deadlines/national", async (_req, reply) => {
    reply.header("cache-control", "public, max-age=3600");
    return nationalElection();
  });

  // Public: read deadlines for any state.
  app.get<{ Querystring: { state?: string } }>("/deadlines", async (req, reply) => {
    const state = req.query.state?.toUpperCase();
    if (!state || !/^[A-Z]{2}$/.test(state)) {
      return reply.code(400).send({ error: "two-letter state code required" });
    }
    if (!KNOWN_STATES.includes(state)) {
      return reply.code(404).send({ error: "unknown_state", hint: "two-letter US state code or DC" });
    }
    reply.header("cache-control", "public, max-age=3600");
    return withNext(state);
  });

  // Authenticated: derive deadlines from the user's stored OCDID/jurisdiction.
  app.get("/deadlines/mine", async (req, reply) => {
    const user = await requireUser(req).catch(() => null);
    if (!user) return reply.code(401).send({ error: "unauthorized" });
    const state = stateFromOcdId(user.jurisdictionOcdId);
    if (!state) return reply.code(404).send({ error: "no_state_known", hint: "set your ZIP first" });
    return withNext(state);
  });

  // Bonus: iCalendar export for the user's three key dates.
  app.get<{ Querystring: { state: string } }>("/deadlines/ics", async (req, reply) => {
    const state = req.query.state?.toUpperCase();
    if (!state || !/^[A-Z]{2}$/.test(state)) return reply.code(400).send({ error: "state required" });
    const d = getStateDeadlines(state);
    const ics = buildIcs(d, state);
    reply.header("content-type", "text/calendar; charset=utf-8");
    reply.header("content-disposition", `attachment; filename="iv-${state}-deadlines.ics"`);
    return ics;
  });
}

function buildIcs(d: ReturnType<typeof getStateDeadlines>, state: string): string {
  const events = (
    [
      { title: `Voter registration deadline (${state})`, date: d.voterRegistrationDeadline },
      { title: d.mailBallot.allMail ? `Mail ballot request deadline — different address only (${state})` : `Mail ballot request deadline (${state})`, date: d.mailBallotRequestDeadline },
      { title: `Early voting begins (${state})`, date: d.earlyVotingStart },
      { title: `Election Day (${state})`, date: d.electionDay },
    ] as { title: string; date: string | null }[]
  ).filter((e): e is { title: string; date: string } => !!e.date);
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Intelligent Voting//Deadlines//EN",
    ...events.flatMap((e) => [
      "BEGIN:VEVENT",
      `UID:${e.date}-${slug(e.title)}@intelligent-voting.app`,
      `DTSTAMP:${nowStamp()}`,
      `DTSTART;VALUE=DATE:${e.date.replace(/-/g, "")}`,
      `SUMMARY:${e.title}`,
      "END:VEVENT",
    ]),
    "END:VCALENDAR",
  ];
  return lines.join("\r\n");
}

function nowStamp(): string {
  const d = new Date();
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d+Z/, "Z");
}
function slug(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-");
}
