import type { FastifyInstance } from "fastify";
import { prisma, type Prisma } from "@iv/db";
import { z } from "zod";

const filters = z.object({
  q: z.string().trim().max(120).default(""),
  state: z.string().regex(/^[A-Z]{2}$/).optional(),
  level: z.enum(["FEDERAL", "STATE", "LOCAL"]).optional(),
  period: z.enum(["upcoming", "past"]).default("upcoming"),
  page: z.coerce.number().int().min(1).max(100000).default(1),
});

export async function directoryRoutes(app: FastifyInstance) {
  app.get("/directory", async (req, reply) => {
    const parsed = filters.safeParse(req.query);
    if (!parsed.success) return reply.code(400).send({ error: "invalid_filters" });
    const { q, state, level, period, page: requestedPage } = parsed.data;
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    const jurisdiction = state ? { contains: `/state:${state.toLowerCase()}` } : undefined;
    const where: Prisma.CandidateWhereInput = {
      declared: true,
      race: {
        election: { id: { not: { startsWith: "demo-" } }, level,
          date: period === "past" ? { lt: today } : { gte: today } },
        ...(jurisdiction && { OR: [{ jurisdictionOcdId: jurisdiction },
          { jurisdictionOcdId: null, election: { jurisdictionOcdId: jurisdiction } }] }),
      },
      ...(q && { OR: [{ fullName: { contains: q, mode: "insensitive" } },
        { race: { office: { contains: q, mode: "insensitive" } } },
        { race: { district: { contains: q, mode: "insensitive" } } }] }),
    };
    const pageSize = 24;
    const total = await prisma.candidate.count({ where });
    const page = Math.min(requestedPage, Math.max(1, Math.ceil(total / pageSize)));
    const candidates = await prisma.candidate.findMany({
      where, orderBy: [{ fullName: "asc" }, { id: "asc" }], skip: (page-1) * pageSize, take: pageSize,
      select: { id: true, fullName: true, photoUrl: true, party: true, incumbent: true,
        race: { select: { id: true, office: true, district: true,
          election: { select: { name: true, date: true, level: true, jurisdictionOcdId: true } } } } },
    });
    return { candidates, total, page, pageSize };
  });
}
