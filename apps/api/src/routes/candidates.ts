import type { FastifyInstance } from "fastify";
import { prisma } from "@iv/db";
import { detectSurprises } from "@iv/recommend";
import { getPartyBaseline } from "../data/party-baselines.js";

export async function candidatesRoutes(app: FastifyInstance) {
  app.get<{ Params: { id: string } }>("/candidates/:id", async (req, reply) => {
    const candidate = await prisma.candidate.findUnique({
      where: { id: req.params.id },
      include: {
        stances: {
          include: { topic: true, citations: true },
          orderBy: { topic: { sortOrder: "asc" } },
        },
      },
    });
    if (!candidate) return reply.code(404).send({ error: "not_found" });
    // Candidate detail is heavily read; cache aggressively at the edge.
    reply.header("cache-control", "public, s-maxage=300, stale-while-revalidate=3600");

    const stancesForSurprises = candidate.stances.map((s) => ({
      topicId: s.topicId,
      topicTitle: s.topic.title,
      topicSlug: s.topic.slug,
      stanceScore: s.stanceScore,
    }));
    const surprises = detectSurprises({
      candidateStances: stancesForSurprises,
      baseline: getPartyBaseline(candidate.party),
    });

    return {
      id: candidate.id,
      raceId: candidate.raceId, declared: candidate.declared, fecCandidateId: candidate.fecCandidateId,
      fullName: candidate.fullName,
      party: candidate.party,
      bio: candidate.bio,
      longBio: candidate.longBio,
      photoUrl: candidate.photoUrl,
      campaignUrl: candidate.campaignUrl,
      birthYear: candidate.birthYear,
      hometown: candidate.hometown,
      currentTitle: candidate.currentTitle,
      education: candidate.education,
      religion: candidate.religion,
      priorOffices: candidate.priorOffices,
      endorsements: candidate.endorsements,
      keyIssues: candidate.keyIssues,
      stances: candidate.stances.map((s) => ({
        topicId: s.topicId,
        topicSlug: s.topic.slug,
        topicTitle: s.topic.title,
        stanceScore: s.stanceScore,
        summary: s.summary,
        updatedAt: s.updatedAt.toISOString(),
        citations: s.citations.map((c) => ({
          url: c.url,
          sourceLabel: c.sourceLabel,
          retrievedAt: c.retrievedAt.toISOString(),
        })),
      })),
      surprises,
    };
  });
}
