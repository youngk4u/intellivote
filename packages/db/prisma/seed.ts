/**
 * Seed script: gives us one fully-populated example race so the API & UI
 * have something to render without wiring up live data sources.
 *
 * Candidates and their stances here are FICTIONAL — they exist purely so
 * we can demonstrate the recommendation engine and pro/con UI. Replace
 * with live ingestion before launch (see ARCHITECTURE.md §5).
 *
 * Topics span:
 *   - Economic / governance (healthcare, climate, taxes, education, housing-via-public-safety)
 *   - Civil rights / social (abortion, LGBTQ+, religious freedom, voting rights)
 *   - Hot-button (immigration, public safety, gun policy, labor)
 *
 * Candidate photos use the DiceBear API which generates deterministic
 * avatars from a seed string — no copyright issues, looks reasonable,
 * stable across re-seeds.
 */
import { TOPICS, CANDIDATES } from "../../types/src/sample-ballot.js";
import { prisma, ElectionLevel } from "../src/index.js";

const avatar = (seed: string) =>
  `https://api.dicebear.com/9.x/avataaars-neutral/svg?seed=${encodeURIComponent(seed)}&radius=50`;

async function main() {
  console.log("Seeding intelligent_voting database (expanded taxonomy)…");

  // -- Topics ----------------------------------------------------------------
  const topics = await Promise.all(
    TOPICS.map((t) => prisma.policyTopic.upsert({ where: { slug: t.slug }, create: t, update: t })),
  );
  const topicBySlug = Object.fromEntries(topics.map((t) => [t.slug, t]));

  // -- Election + race -------------------------------------------------------
  const election = await prisma.election.upsert({
    where: { id: "demo-election-2026" },
    create: {
      id: "demo-election-2026",
      name: "2026 Demo General Election",
      date: new Date("2026-11-03"),
      level: ElectionLevel.LOCAL,
      jurisdictionOcdId: "ocd-division/country:us/state:ca/place:demo_city",
    },
    update: {},
  });

  const race = await prisma.race.upsert({
    where: { id: "demo-race-mayor" },
    create: {
      id: "demo-race-mayor",
      electionId: election.id,
      office: "Mayor",
      district: "Demo City",
      description: "Open seat. Three candidates on the ballot.",
    },
    update: {},
  });

  // -- Candidates + stances --------------------------------------------------
  for (const c of CANDIDATES) {
    const id = `demo-${c.name.toLowerCase().split(" ")[0]}`;
    const candidate = await prisma.candidate.upsert({
      where: { id },
      create: {
        id,
        raceId: race.id,
        fullName: c.name,
        party: c.party,
        bio: c.bio,
        longBio: c.longBio,
        photoUrl: avatar(c.name),
        campaignUrl: c.campaignUrl,
        birthYear: c.birthYear,
        hometown: c.hometown,
        currentTitle: c.currentTitle,
        education: c.education,
        religion: c.religion,
        priorOffices: c.priorOffices,
        endorsements: c.endorsements,
        keyIssues: c.keyIssues,
      },
      update: {
        fullName: c.name,
        bio: c.bio,
        longBio: c.longBio,
        photoUrl: avatar(c.name),
        campaignUrl: c.campaignUrl,
        birthYear: c.birthYear,
        hometown: c.hometown,
        currentTitle: c.currentTitle,
        education: c.education,
        religion: c.religion,
        priorOffices: c.priorOffices,
        endorsements: c.endorsements,
        keyIssues: c.keyIssues,
      },
    });

    // Stances: delete and re-create so the topic set stays consistent
    // when we re-run the seed after expanding the taxonomy.
    await prisma.candidateStance.deleteMany({ where: { candidateId: candidate.id } });
    for (const [slug, s] of Object.entries(c.stances)) {
      const topic = topicBySlug[slug];
      if (!topic) {
        console.warn(`No topic for slug ${slug} — skipping`);
        continue;
      }
      await prisma.candidateStance.create({
        data: {
          candidateId: candidate.id,
          topicId: topic.id,
          stanceScore: s.score,
          summary: s.summary,
          citations: { create: s.sources.map((src) => ({ url: src.url, sourceLabel: src.label })) },
        },
      });
    }
  }

  // -- Ad slot ---------------------------------------------------------------
  await prisma.adSlot.upsert({
    where: { id: "demo-ad-slot" },
    create: { id: "demo-ad-slot", raceId: race.id, surface: "candidate-detail", active: true },
    update: {},
  });

  console.log("Seed complete:", { topics: topics.length, candidates: CANDIDATES.length });
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
