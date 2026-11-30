/**
 * One-off bootstrap: promote 3 demo users to bipartisan moderators so the
 * moderation queue's dual-sign-off rule has anyone to sign with.
 *
 * Usage:
 *   pnpm tsx scripts/seed-moderators.ts
 *
 * Idempotent — re-running just updates leans.
 */
import { prisma } from "../packages/db/src/index.js";

const SEEDS = [
  { email: "moderator-left@demo.local",   lean: "LEFT"   as const },
  { email: "moderator-center@demo.local", lean: "CENTER" as const },
  { email: "moderator-right@demo.local",  lean: "RIGHT"  as const },
];

async function main() {
  for (const s of SEEDS) {
    const user = await prisma.user.upsert({
      where: { email: s.email },
      create: { email: s.email, name: `Demo Moderator (${s.lean})`, ageVerifiedAt: new Date() },
      update: { ageVerifiedAt: new Date() },
    });
    await prisma.moderator.upsert({
      where: { userId: user.id },
      create: { userId: user.id, declaredLean: s.lean, active: true },
      update: { declaredLean: s.lean, active: true },
    });
    console.log(`Moderator ${s.email} → ${s.lean}`);
  }
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
