import type { FastifyInstance } from "fastify";
import { prisma } from "@iv/db";
import { pickNextCandidate } from "@iv/ads";
// Selection and logging share a transaction and a per-slot lock. The report
// reads the same impression table used for rotation.
export async function adsRoutes(app: FastifyInstance) {
  app.post<{ Params: { slotId: string } }>("/ads/:slotId/serve", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    const result = await prisma.$transaction(async tx => {
      const slotId = req.params.slotId;
      const locked = await tx.$queryRaw<{raceId: string}[]>`
        SELECT "raceId" FROM "AdSlot" WHERE id = ${slotId} AND active = true FOR UPDATE
      `;
      if (!locked[0]) return { inactive: true } as const;
      const today = new Date();
      today.setUTCHours(0, 0, 0, 0);
      const messages = await tx.campaignMessage.findMany({
        where: { active: true, candidate: { raceId: locked[0].raceId, declared: true, race: { election: { date: { gte: today } } } } },
        include: { candidate: { select: { fullName: true } } },
        orderBy: { candidateId: "asc" },
      });
      const eligible = messages.filter(m => /^https:\/\//i.test(m.url) && m.sponsor.trim() && m.message.trim());
      if (!eligible.length) return null;
      const grouped = await tx.adImpression.groupBy({
        by: ["candidateId"], where: { slotId, sponsored: true, servedAt: { gte: new Date(Date.now() - 86400000) } },
        _count: { _all: true },
      });
      const { servedCandidateId } = pickNextCandidate({
        candidateIds: eligible.map(m => m.candidateId),
        impressionCounts: Object.fromEntries(grouped.map(g => [g.candidateId, g._count._all])),
        tiebreakerSeed: Date.now(),
      });
      const ad = eligible.find(m => m.candidateId === servedCandidateId)!;
      await tx.adImpression.create({ data: { slotId, candidateId: ad.candidateId, sponsored: true } });
      return { candidateId: ad.candidateId, candidateName: ad.candidate.fullName, sponsor: ad.sponsor, message: ad.message, creativeUrl: ad.url };
    });
    if (!result) return reply.code(204).send();
    if ("inactive" in result) return reply.code(404).send({ error: "slot_inactive" });
    return result;
  });

  app.get("/transparency/ads", async () => {
    const since = new Date(Date.now() - 7 * 24 * 3600 * 1000);
    const [slots, deliveries] = await Promise.all([
      prisma.adSlot.findMany({
        where: { surface: "race" },
        include: { race: { select: { id: true, office: true, candidates: { orderBy: {fullName: "asc"},
          select: { id: true, fullName: true, campaignMessage: { select: { active: true } } } } } } },
      }),
      prisma.adImpression.groupBy({ by: ["slotId", "candidateId"],
        where: { sponsored: true, servedAt: { gte: since } }, _count: { _all: true } }),
    ]);
    const bySlot = new Map<string, Map<string, number>>();
    for (const d of deliveries) {
      const counts = bySlot.get(d.slotId) ?? new Map<string, number>();
      counts.set(d.candidateId, d._count._all);
      bySlot.set(d.slotId, counts);
    }
    return slots.map(s => {
      const counts = bySlot.get(s.id);
      const total = [...(counts?.values() ?? [])].reduce((sum,n) => sum+n,0);
      return {
        slotId: s.id,
        race: { id: s.race.id, office: s.race.office },
        windowDays: 7,
        totalImpressions: total,
        perCandidate: s.race.candidates.map((c) => ({
          id: c.id,
          name: c.fullName, active: c.campaignMessage?.active ?? false,
          impressions: counts?.get(c.id) ?? 0,
          share: total === 0 ? 0 : (counts?.get(c.id) ?? 0) / total,
        })),
      };
    });
  });
}
