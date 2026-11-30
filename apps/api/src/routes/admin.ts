/**
 * Moderator-only routes for reviewing pending pro/con submissions.
 *
 * Authorization: requireUser as usual + a Moderator row attached to the user.
 * Outcome resolution: each decision is recorded; the final outcome is computed
 * via the pure `decideOutcome()` rule (see lib/moderation-rule.ts) and
 * persisted to the submission.
 */
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "@iv/db";
import { requireUser } from "../lib/auth.js";
import { decideOutcome, type Decision } from "../lib/moderation-rule.js";

const DecideBody = z.object({
  verdict: z.enum(["APPROVE", "REJECT"]),
  notes: z.string().max(500).optional(),
});

async function requireModerator(req: Parameters<typeof requireUser>[0]) {
  const user = await requireUser(req);
  const mod = await prisma.moderator.findUnique({ where: { userId: user.id } });
  if (!mod || !mod.active) {
    throw Object.assign(new Error("not_a_moderator"), { statusCode: 403 });
  }
  return { user, moderator: mod };
}

export async function adminRoutes(app: FastifyInstance) {
  app.get("/admin/submissions", async (req, reply) => {
    await requireModerator(req);
    const status = (req.query as { status?: string }).status ?? "PENDING";
    const rows = await prisma.proConSubmission.findMany({
      where: { status: status as "PENDING" | "APPROVED" | "REJECTED" },
      orderBy: { createdAt: "asc" },
      take: 50,
      include: {
        candidate: { select: { id: true, fullName: true, party: true } },
        decisions: {
          include: { moderator: { select: { id: true, declaredLean: true } } },
        },
      },
    });
    return rows.map((r) => ({
      id: r.id,
      side: r.side,
      body: r.body,
      citations: r.citations,
      mediaUrl: r.mediaUrl,
      mediaKind: r.mediaKind,
      createdAt: r.createdAt.toISOString(),
      candidate: r.candidate,
      decisionsSoFar: r.decisions.map((d) => ({
        moderatorId: d.moderatorId,
        lean: d.moderator.declaredLean,
        verdict: d.verdict,
        notes: d.notes,
      })),
      // Tell the UI what's needed for finalization.
      stateHint: hintFor(r.decisions.map((d) => ({
        moderatorId: d.moderatorId,
        lean: d.moderator.declaredLean as Decision["lean"],
        verdict: d.verdict as Decision["verdict"],
      }))),
    }));
    return reply;
  });

  // Read-only DB health summary for operators. No moderator gate — this
  // is observability, not a privileged action. Lock it behind ADMIN_TOKEN
  // before exposing publicly in production.
  app.get("/admin/data-summary", async (_req, reply) => {
    const races = await prisma.race.findMany({
      select: { id: true, office: true, candidates: { select: { id: true, declared: true } } },
    });
    const candidateRows = await prisma.candidate.findMany({
      select: { id: true, longBio: true, photoUrl: true, campaignUrl: true },
    });
    const stances = await prisma.candidateStance.groupBy({
      by: ["candidateId"], _count: true,
    });
    const stancesByCandidate = new Map(stances.map((s) => [s.candidateId, s._count]));

    const sourceOf = (id: string) => id.split(":")[0] ?? "(unknown)";
    const bySource = new Map<string, {
      races: number; candidates: number; declared: number;
      withBio: number; withPhoto: number; withCampaignUrl: number; withStances: number;
    }>();
    const ensure = (src: string) => {
      const v = bySource.get(src);
      if (v) return v;
      const fresh = { races: 0, candidates: 0, declared: 0, withBio: 0, withPhoto: 0, withCampaignUrl: 0, withStances: 0 };
      bySource.set(src, fresh);
      return fresh;
    };
    for (const r of races) ensure(sourceOf(r.id)).races += 1;
    for (const c of candidateRows) {
      const s = ensure(sourceOf(c.id));
      s.candidates += 1;
      if (c.longBio) s.withBio += 1;
      if (c.photoUrl) s.withPhoto += 1;
      if (c.campaignUrl) s.withCampaignUrl += 1;
      if ((stancesByCandidate.get(c.id) ?? 0) > 0) s.withStances += 1;
    }

    // Per-office breakdown so you can spot offices that have races but
    // no declared candidates anywhere (parsing failed for that office).
    const byOffice = new Map<string, { races: number; declaredAny: number }>();
    for (const r of races) {
      const ob = byOffice.get(r.office) ?? { races: 0, declaredAny: 0 };
      ob.races += 1;
      if (r.candidates.some((c) => c.declared !== false)) ob.declaredAny += 1;
      byOffice.set(r.office, ob);
    }

    // Last sync time per source.
    const allSyncs = await prisma.syncLog.findMany({ orderBy: { finishedAt: "desc" }, take: 200 });
    const lastSyncBySource = new Map<string, typeof allSyncs[number]>();
    for (const s of allSyncs) if (!lastSyncBySource.has(s.source)) lastSyncBySource.set(s.source, s);

    reply.header("cache-control", "no-store");
    return {
      sources: [...bySource.entries()].map(([source, c]) => ({ source, ...c })).sort((a, b) => b.candidates - a.candidates),
      offices: [...byOffice.entries()].map(([office, c]) => ({ office, ...c })).sort((a, b) => a.office.localeCompare(b.office)),
      lastSyncs: [...lastSyncBySource.values()].map((s) => ({
        source: s.source,
        jurisdiction: s.jurisdiction,
        cycle: s.cycle,
        finishedAt: s.finishedAt.toISOString(),
        raceCount: s.raceCount,
        candidateCount: s.candidateCount,
        durationMs: s.durationMs,
        errors: s.errors,
      })),
      totals: {
        races: races.length,
        candidates: candidateRows.length,
        candidatesWithBio: candidateRows.filter((c) => c.longBio).length,
        candidatesWithPhoto: candidateRows.filter((c) => c.photoUrl).length,
        candidatesWithCampaignUrl: candidateRows.filter((c) => c.campaignUrl).length,
        candidatesWithStances: stancesByCandidate.size,
      },
    };
  });

  app.post<{ Params: { id: string } }>("/admin/submissions/:id/decide", async (req, reply) => {
    const { user, moderator } = await requireModerator(req);
    const parsed = DecideBody.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });
    const submissionId = req.params.id;

    // One decision per moderator per submission. Update if exists.
    await prisma.moderationDecision.upsert({
      where: { submissionId_moderatorId: { submissionId, moderatorId: moderator.id } },
      create: {
        submissionId,
        moderatorId: moderator.id,
        reviewerId: user.id,
        verdict: parsed.data.verdict,
        notes: parsed.data.notes ?? null,
      },
      update: { verdict: parsed.data.verdict, notes: parsed.data.notes ?? null },
    });

    // Re-load all decisions and compute the new outcome.
    const allDecisions = await prisma.moderationDecision.findMany({
      where: { submissionId },
      include: { moderator: { select: { declaredLean: true } } },
    });
    const outcome = decideOutcome(
      allDecisions.map((d) => ({
        moderatorId: d.moderatorId,
        lean: d.moderator.declaredLean as Decision["lean"],
        verdict: d.verdict as Decision["verdict"],
      })),
    );
    const newStatus = outcome === "APPROVED" ? "APPROVED" : outcome === "REJECTED" ? "REJECTED" : "PENDING";
    await prisma.proConSubmission.update({
      where: { id: submissionId },
      data: { status: newStatus },
    });
    return { ok: true, outcome, decisionCount: allDecisions.length };
  });
}

function hintFor(decisions: Decision[]) {
  const outcome = decideOutcome(decisions);
  if (outcome === "APPROVED") return "Already approved.";
  if (outcome === "REJECTED") return "Already rejected.";
  const rejects = decisions.filter((d) => d.verdict === "REJECT");
  if (rejects.length === 0) return "Needs first review.";
  if (rejects.length === 1) return `Needs one more REJECT from a moderator with a different lean (current: ${rejects[0]!.lean}).`;
  const leans = new Set(rejects.map((r) => r.lean));
  if (leans.size === 1) {
    const have = [...leans][0];
    return `Two REJECTs received but both ${have}. Need a REJECT from a different lean (or any APPROVE) to finalize.`;
  }
  return "Pending.";
}
