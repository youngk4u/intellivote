import type { FastifyInstance } from "fastify";
import { prisma } from "@iv/db";

/**
 * Sync status — when was each external source last refreshed.
 * Public; cacheable for a minute. Used by the UI to show "data last
 * refreshed X ago" so users know nothing is being pulled live.
 */
export async function syncStatusRoutes(app: FastifyInstance) {
  app.get<{ Querystring: { jurisdiction?: string } }>("/sync-status", async (req, reply) => {
    const where = req.query.jurisdiction
      ? { jurisdiction: req.query.jurisdiction.toUpperCase() }
      : {};
    // Latest log per (source, jurisdiction) — Postgres-friendly approach.
    const rows = await prisma.syncLog.findMany({
      where,
      orderBy: { finishedAt: "desc" },
      take: 20,
    });
    // Reduce to most recent per source for the requested jurisdiction.
    const bySource = new Map<string, typeof rows[number]>();
    for (const r of rows) {
      if (!bySource.has(r.source)) bySource.set(r.source, r);
    }
    reply.header("cache-control", "public, max-age=60");
    return [...bySource.values()].map((r) => ({
      source: r.source,
      jurisdiction: r.jurisdiction,
      cycle: r.cycle,
      finishedAt: r.finishedAt.toISOString(),
      raceCount: r.raceCount,
      candidateCount: r.candidateCount,
      ok: !r.errors,
      error: r.errors,
    }));
  });
}
