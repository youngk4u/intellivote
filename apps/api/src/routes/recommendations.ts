import type { FastifyInstance } from "fastify";
import { prisma } from "@iv/db";
import { rankCandidates, score, type CandidateStance, type UserPref } from "@iv/recommend";
import { requireUser } from "../lib/auth.js";
import type { CandidateRecommendation } from "@iv/types";

export async function recommendationsRoutes(app: FastifyInstance) {
  // Single-candidate match — used by the candidate detail page to show
  // the "plain English" alignment summary without re-fetching the whole race.
  app.get<{ Params: { id: string } }>("/candidates/:id/match", async (req, reply) => {
    const user = await requireUser(req);
    const [prefs, candidate] = await Promise.all([
      prisma.userPreference.findMany({ where: { userId: user.id } }),
      prisma.candidate.findUnique({
        where: { id: req.params.id },
        include: { stances: { include: { topic: true, citations: true } } },
      }),
    ]);
    if (!candidate) return reply.code(404).send({ error: "not_found" });
    if (prefs.length === 0) return { hasPreferences: false, score: null, perTopic: [] };

    const userPrefs: UserPref[] = prefs.map((p) => ({ topicId: p.topicId, stance: p.stance, weight: p.weight, dealbreaker: p.dealbreaker }));
    const stances: CandidateStance[] = candidate.stances.map((s) => ({
      topicId: s.topicId,
      topicTitle: s.topic.title,
      stanceScore: s.stanceScore,
      citationUrls: s.citations.map((c) => c.url),
    }));
    const result = score(userPrefs, stances);
    return { hasPreferences: true, score: result.perTopic.length && candidate.declared ? result.total : null, perTopic: result.perTopic };
  });

  app.get<{ Querystring: { raceId: string } }>("/recommendations", async (req, reply) => {
    const user = await requireUser(req);
    const raceId = req.query.raceId;
    if (!raceId) return reply.code(400).send({ error: "raceId required" });

    const [prefs, candidates] = await Promise.all([
      prisma.userPreference.findMany({ where: { userId: user.id } }),
      prisma.candidate.findMany({
        where: { raceId, declared: true },
        orderBy: [{ fullName: "asc" }, { id: "asc" }],
        include: {
          stances: { include: { topic: true, citations: true } },
        },
      }),
    ]);

    if (prefs.length === 0) {
      return reply.code(400).send({ error: "no_preferences", message: "Set policy preferences first" });
    }

    const userPrefs: UserPref[] = prefs.map((p) => ({
      topicId: p.topicId,
      stance: p.stance,
      weight: p.weight,
      dealbreaker: p.dealbreaker,
    }));

    const candidatePayloads = candidates.map((c) => ({
      candidate: c,
      stances: c.stances.map<CandidateStance>((s) => ({
        topicId: s.topicId,
        topicTitle: s.topic.title,
        stanceScore: s.stanceScore,
        citationUrls: s.citations.map((cit) => cit.url),
      })),
    }));

    const ranked = rankCandidates(userPrefs, candidatePayloads);

    // Split: candidates with at least one overlapping topic get a real score
    // and rank; candidates with zero overlap go in `unrated` so the UI can
    // surface them honestly instead of showing them as 0% bottom-of-list.
    const rankedOut: CandidateRecommendation[] = [];
    const unratedOut: { candidate: CandidateRecommendation["candidate"]; reason: string }[] = [];
    for (const { candidate, result } of ranked) {
      const cardCandidate = {
        id: candidate.id,
        fullName: candidate.fullName,
        party: candidate.party,
        incumbent: candidate.incumbent,
        photoUrl: candidate.photoUrl,
      };
      if (result.perTopic.length === 0) {
        const hasAnyStances = candidatePayloads.find((p) => p.candidate.id === candidate.id)?.stances.length ?? 0;
        unratedOut.push({
          candidate: cardCandidate,
          reason:
            hasAnyStances === 0
              ? "We don't have policy data for this candidate yet."
              : "This candidate has stances, but none on the topics you weighted.",
        });
        continue;
      }
      rankedOut.push({
        candidate: cardCandidate,
        score: result.total,
        perTopic: result.perTopic,
      });
    }
    return { ranked: rankedOut, unrated: unratedOut, weightedTopics: prefs.filter((p) => p.weight > 0).length };
  });
}
