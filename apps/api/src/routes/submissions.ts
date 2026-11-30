import type { FastifyInstance } from "fastify";
import { prisma } from "@iv/db";
import {
  CreateSubmissionBody, MAX_VIDEO_BYTES,
  VoteSubmissionBody,
  classifyMediaUrl,
  type SubmissionView,
  type SubmissionsResponse,
} from "@iv/types";
import { requireUser } from "../lib/auth.js";
import { randomUUID } from "node:crypto";
import { decodeVideo } from "../lib/video.js";
import { prefilter } from "../lib/moderation-rule.js";

/**
 * Pro/Con submissions are returned in a balanced shape: top N from EACH
 * side, ranked by Wilson lower bound (not raw upvotes), so that brigading
 * can't tilt the displayed feed.
 *
 * Arguments can carry one piece of media — a YouTube/Vimeo video, or a
 * direct https video/audio/image file — stored as a LINK (see
 * packages/types/src/media.ts for why). Media goes through the same
 * PENDING → moderator-approval flow as the text.
 */
export async function submissionsRoutes(app: FastifyInstance) {
  app.get<{ Querystring: { candidateId: string; perSide?: string } }>(
    "/submissions",
    async (req, reply) => {
      const candidateId = req.query.candidateId;
      if (!candidateId) return reply.code(400).send({ error: "candidateId required" });
      const perSide = Math.min(20, Math.max(1, Number(req.query.perSide ?? 5)));

      // Optional auth: signed-in users get their own vote echoed back so the
      // UI can highlight it. Guests simply get myVote: null.
      const viewer = await requireUser(req).catch(() => null);

      const fetchSide = (side: "SUPPORT" | "OPPOSE") =>
        prisma.proConSubmission.findMany({
          where: { candidateId, side, status: "APPROVED" },
          orderBy: [{ upvotes: "desc" }, { createdAt: "desc" }],
          take: perSide * 4, // we'll re-rank by Wilson and take top N
        });
      const [support, oppose, supportTotal, opposeTotal, pending] = await Promise.all([
        fetchSide("SUPPORT"),
        fetchSide("OPPOSE"),
        prisma.proConSubmission.count({ where: { candidateId, side: "SUPPORT", status: "APPROVED" } }),
        prisma.proConSubmission.count({ where: { candidateId, side: "OPPOSE", status: "APPROVED" } }),
        prisma.proConSubmission.count({ where: { candidateId, status: "PENDING" } }),
      ]);

      const myVotes = new Map<string, 1 | -1>();
      if (viewer) {
        const ids = [...support, ...oppose].map((r) => r.id);
        const votes = await prisma.submissionVote.findMany({
          where: { userId: viewer.id, submissionId: { in: ids } },
          select: { submissionId: true, value: true },
        });
        for (const v of votes) myVotes.set(v.submissionId, v.value === 1 ? 1 : -1);
      }

      const ranked = (rows: typeof support): SubmissionView[] =>
        rows
          .map((r) => ({ row: r, score: wilsonLowerBound(r.upvotes, r.downvotes) }))
          .sort((a, b) => b.score - a.score)
          .slice(0, perSide)
          .map(({ row }) => ({
            id: row.id,
            body: row.body,
            upvotes: row.upvotes,
            downvotes: row.downvotes,
            citations: row.citations,
            mediaUrl: row.mediaUrl,
            mediaKind: row.mediaKind,
            createdAt: row.createdAt.toISOString(),
            myVote: myVotes.get(row.id) ?? null,
          }));

      const sup = ranked(support);
      const opp = ranked(oppose);
      const balanceScore =
        supportTotal === 0 || opposeTotal === 0
          ? 0
          : Math.min(supportTotal, opposeTotal) / Math.max(supportTotal, opposeTotal);

      const res: SubmissionsResponse = {
        support: sup,
        oppose: opp,
        balanceScore,
        totals: { support: supportTotal, oppose: opposeTotal, pending },
      };
      reply.header("cache-control", viewer ? "private, no-store" : "public, max-age=30");
      return res;
    },
  );

  app.post("/submissions", { bodyLimit: Math.ceil(MAX_VIDEO_BYTES / 3) * 4 + 32768,
    config: { rateLimit: { max: 12, timeWindow: "1 minute" } } }, async (req, reply) => {
    const user = await requireUser(req);
    const parsed = CreateSubmissionBody.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });

    // Media: classify + normalize. Anything we can't embed safely is rejected
    // up front so the author can fix the link instead of waiting on a mod.
    let media: { url: string; kind: SubmissionView["mediaKind"] } | null = null;
    if (parsed.data.mediaUrl) {
      const classified = classifyMediaUrl(parsed.data.mediaUrl);
      if (!classified) {
        return reply.code(400).send({
          error: "unsupported_media",
          hint: "Use an https YouTube or Vimeo link, or a direct https .mp4/.webm/.mp3/.png/.jpg file.",
        });
      }
      media = { url: classified.url, kind: classified.kind };
    }

    // Pre-filter — flagged content still goes to PENDING (a human reviews
    // it), it is never auto-rejected, but we record the reasons so
    // moderators see them in the queue.
    const flag = prefilter(parsed.data.body);

    const video = parsed.data.videoBase64 ? decodeVideo(parsed.data.videoBase64) : null;
    if (parsed.data.videoBase64 && !video) return reply.code(400).send({ error: "invalid_video" });
    const id = randomUUID();
    const created = await prisma.proConSubmission.create({
      data: {
        id,
        candidateId: parsed.data.candidateId,
        authorId: user.id,
        side: parsed.data.side,
        body: parsed.data.body,
        citations: parsed.data.citations,
        mediaUrl: video ? `/api/submission-video/${id}` : media?.url ?? null,
        video: video ? { create: video } : undefined,
        mediaKind: video ? "VIDEO" : media?.kind ?? null,
        status: "PENDING",
        flags: { create: flag.reasons.map(reason => ({ reporterId: user.id, reason: `prefilter:${reason}` })) },
      },
      select: { id: true, status: true, mediaKind: true },
    });

    return created;
  });

  app.post<{ Params: { id: string } }>("/submissions/:id/vote", async (req, reply) => {
    const user = await requireUser(req);
    const parsed = VoteSubmissionBody.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });
    const submissionId = req.params.id;

    const target = await prisma.proConSubmission.findUnique({
      where: { id: submissionId },
      select: { status: true },
    });
    if (!target || target.status !== "APPROVED") return reply.code(404).send({ error: "not_found" });

    // Idempotent vote: change existing or insert new.
    const existing = await prisma.submissionVote.findUnique({
      where: { submissionId_userId: { submissionId, userId: user.id } },
    });

    await prisma.$transaction(async (tx) => {
      if (existing) {
        if (existing.value === parsed.data.value) return; // no-op
        await tx.submissionVote.update({
          where: { id: existing.id },
          data: { value: parsed.data.value },
        });
        await tx.proConSubmission.update({
          where: { id: submissionId },
          data:
            parsed.data.value === 1
              ? { upvotes: { increment: 1 }, downvotes: { decrement: 1 } }
              : { downvotes: { increment: 1 }, upvotes: { decrement: 1 } },
        });
      } else {
        await tx.submissionVote.create({
          data: { submissionId, userId: user.id, value: parsed.data.value },
        });
        await tx.proConSubmission.update({
          where: { id: submissionId },
          data: parsed.data.value === 1 ? { upvotes: { increment: 1 } } : { downvotes: { increment: 1 } },
        });
      }
    });

    const after = await prisma.proConSubmission.findUnique({
      where: { id: submissionId },
      select: { upvotes: true, downvotes: true },
    });
    return { ok: true, upvotes: after?.upvotes ?? 0, downvotes: after?.downvotes ?? 0, myVote: parsed.data.value };
  });

  // Retract a vote.
  app.delete<{ Params: { id: string } }>("/submissions/:id/vote", async (req, reply) => {
    const user = await requireUser(req);
    const submissionId = req.params.id;
    const existing = await prisma.submissionVote.findUnique({
      where: { submissionId_userId: { submissionId, userId: user.id } },
    });
    if (!existing) {
      const cur = await prisma.proConSubmission.findUnique({
        where: { id: submissionId },
        select: { upvotes: true, downvotes: true },
      });
      if (!cur) return reply.code(404).send({ error: "not_found" });
      return { ok: true, upvotes: cur.upvotes, downvotes: cur.downvotes, myVote: null };
    }
    await prisma.$transaction([
      prisma.submissionVote.delete({ where: { id: existing.id } }),
      prisma.proConSubmission.update({
        where: { id: submissionId },
        data: existing.value === 1 ? { upvotes: { decrement: 1 } } : { downvotes: { decrement: 1 } },
      }),
    ]);
    const after = await prisma.proConSubmission.findUnique({
      where: { id: submissionId },
      select: { upvotes: true, downvotes: true },
    });
    return { ok: true, upvotes: after?.upvotes ?? 0, downvotes: after?.downvotes ?? 0, myVote: null };
  });
}

/**
 * Wilson score 95% lower bound. Better than raw upvotes for ranking
 * because a 5/5 post outranks a 50/100 post correctly.
 */
function wilsonLowerBound(up: number, down: number): number {
  const n = up + down;
  if (n === 0) return 0;
  const z = 1.96;
  const phat = up / n;
  return (
    (phat + (z * z) / (2 * n) - z * Math.sqrt((phat * (1 - phat) + (z * z) / (4 * n)) / n)) /
    (1 + (z * z) / n)
  );
}
