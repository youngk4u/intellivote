/**
 * User's saved ballot picks. Personal notes only — never transmitted
 * to any election authority.
 */
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "@iv/db";
import { requireUser } from "../lib/auth.js";

const PickBody = z.object({
  raceId: z.string(),
  candidateId: z.string(),
});

export async function ballotRoutes(app: FastifyInstance) {
  app.get("/ballot", async (req) => {
    const user = await requireUser(req);
    const picks = await prisma.ballotPick.findMany({
      where: { userId: user.id },
      include: {
        race: { include: { election: { select: { name: true, date: true } } } },
        candidate: { select: { id: true, fullName: true, party: true, photoUrl: true, currentTitle: true } },
      },
      orderBy: { savedAt: "desc" },
    });
    return picks.map((p) => ({
      raceId: p.raceId,
      candidateId: p.candidateId,
      savedAt: p.savedAt.toISOString(),
      race: {
        office: p.race.office,
        district: p.race.district,
        election: { name: p.race.election.name, date: p.race.election.date.toISOString() },
      },
      candidate: p.candidate,
    }));
  });

  app.post("/ballot/pick", async (req, reply) => {
    const user = await requireUser(req);
    const parsed = PickBody.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });

    // Validate the candidate is actually in the race.
    const cand = await prisma.candidate.findUnique({
      where: { id: parsed.data.candidateId },
      select: { raceId: true, declared: true },
    });
    if (!cand || !cand.declared || cand.raceId.startsWith("fec:") || cand.raceId !== parsed.data.raceId) {
      return reply.code(400).send({ error: "candidate_not_in_race" });
    }

    const pick = await prisma.ballotPick.upsert({
      where: { userId_raceId: { userId: user.id, raceId: parsed.data.raceId } },
      create: { userId: user.id, raceId: parsed.data.raceId, candidateId: parsed.data.candidateId },
      update: { candidateId: parsed.data.candidateId },
    });
    return { ok: true, pick };
  });

  app.delete<{ Params: { raceId: string } }>("/ballot/pick/:raceId", async (req, reply) => {
    const user = await requireUser(req);
    await prisma.ballotPick.delete({
      where: { userId_raceId: { userId: user.id, raceId: req.params.raceId } },
    }).catch(() => null);
    return reply.code(204).send();
  });
}
