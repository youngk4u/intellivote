import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "@iv/db";
import { SetPreferencesBody, PreferenceItem } from "@iv/types";
import { requireUser } from "../lib/auth.js";
import { extractPreferences } from "../lib/extract-prefs.js";

const ExtractBody = z.object({
  text: z.string().min(20).max(4000),
  save: z.boolean().optional().default(false),
});

export async function preferencesRoutes(app: FastifyInstance) {
  app.get("/preferences", async (req) => {
    const user = await requireUser(req);
    return prisma.userPreference.findMany({
      where: { userId: user.id },
      include: { topic: true },
    });
  });

  // The full editor sends a complete selection. Quick-start and text entry
  // still patch only the topics their respective forms expose.
  app.put("/preferences", async (req, reply) => {
    const user = await requireUser(req);
    const parsed = z.object({ preferences: z.array(PreferenceItem) }).safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "invalid_preferences" });
    await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id} FOR UPDATE`;
      await tx.userPreference.deleteMany({ where: { userId: user.id } });
      if (parsed.data.preferences.length) await tx.userPreference.createMany({
        data: parsed.data.preferences.map(p => ({ ...p, userId: user.id })),
      });
    });
    return { ok: true };
  });

  app.post("/preferences", async (req, reply) => {
    const user = await requireUser(req);
    const parsed = SetPreferencesBody.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });

    await prisma.$transaction(
      parsed.data.preferences.map((p) =>
        prisma.userPreference.upsert({
          where: { userId_topicId: { userId: user.id, topicId: p.topicId } },
          create: { userId: user.id, topicId: p.topicId, stance: p.stance, weight: p.weight, dealbreaker: p.dealbreaker ?? false },
          update: { stance: p.stance, weight: p.weight, dealbreaker: p.dealbreaker ?? false },
        }),
      ),
    );
    return { ok: true };
  });

  // Free-form text → structured preferences. Returns the extraction for
  // the user to review; only persists if `save: true`. Saving NEVER
  // happens silently.
  app.post("/preferences/from-text", async (req, reply) => {
    const user = await requireUser(req);
    const parsed = ExtractBody.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });

    const topics = await prisma.policyTopic.findMany({
      select: { id: true, slug: true, title: true, leftAnchor: true, rightAnchor: true },
    });
    const { source, prefs } = await extractPreferences({ text: parsed.data.text, topics });

    // Map slugs back to topic ids.
    const bySlug = Object.fromEntries(topics.map((t) => [t.slug, t]));
    const resolved = prefs
      .filter((p) => bySlug[p.topicSlug])
      .map((p) => ({
        topicId: bySlug[p.topicSlug]!.id,
        topicSlug: p.topicSlug,
        topicTitle: bySlug[p.topicSlug]!.title,
        stance: p.stance,
        weight: p.weight,
        evidence: p.evidence,
      }));

    // Optionally persist + cache the source text on the user.
    if (parsed.data.save && resolved.length > 0) {
      await prisma.user.update({
        where: { id: user.id },
        data: { selfDescription: parsed.data.text },
      });
      await prisma.$transaction(
        resolved.map((p) =>
          prisma.userPreference.upsert({
            where: { userId_topicId: { userId: user.id, topicId: p.topicId } },
            create: { userId: user.id, topicId: p.topicId, stance: p.stance, weight: p.weight },
            update: { stance: p.stance, weight: p.weight },
          }),
        ),
      );
    }

    return { source, saved: parsed.data.save, prefs: resolved };
  });
}
