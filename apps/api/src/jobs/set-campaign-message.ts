/** Operator-managed activation after a campaign's sponsorship has been verified. */
import { readFile } from "node:fs/promises";
import { prisma } from "@iv/db";
import { z } from "zod";

const placement = z.object({ candidateId: z.string().min(1), sponsor: z.string().trim().min(1).max(160),
  message: z.string().trim().min(1).max(360), url: z.string().url().regex(/^https:\/\//i), active: z.boolean() }).strict();

async function main() {
  if (!process.argv[2]) throw new Error("Pass the campaign message JSON file path.");
  const data = placement.parse(JSON.parse(await readFile(process.argv[2], "utf8")));
  await prisma.$transaction(async tx => {
    const candidate = await tx.candidate.findUniqueOrThrow({ where: { id: data.candidateId } });
    if (data.active && !candidate.declared) throw new Error("Only declared candidates can sponsor a placement.");
    await tx.campaignMessage.upsert({ where: { candidateId: candidate.id }, update: data, create: data });
    const id = `campaign:${candidate.raceId}`;
    await tx.adSlot.upsert({ where: { id }, update: {}, create: { id, raceId: candidate.raceId, surface: "race" } });
  });
}
main().catch(err => { console.error(err.message); process.exitCode = 1; }).finally(() => prisma.$disconnect());
