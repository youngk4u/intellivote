import type { FastifyInstance } from "fastify";
import { prisma } from "@iv/db";

export async function topicsRoutes(app: FastifyInstance) {
  app.get("/topics", async () => {
    return prisma.policyTopic.findMany({
      orderBy: { sortOrder: "asc" },
      select: {
        id: true, slug: true, title: true, description: true,
        leftAnchor: true, rightAnchor: true,
      },
    });
  });
}
