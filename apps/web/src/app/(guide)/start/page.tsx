import { api } from "@/lib/api";
import { OnboardingWizard } from "./wizard";

export const dynamic = "force-dynamic";

// The 5 most-differentiating topics for our seeded race. In production
// this list will come from a config or be tuned per election cycle.
const ESSENTIAL_SLUGS = ["healthcare", "abortion", "gun-policy", "taxes", "immigration"];

export default async function StartPage() {
  const allTopics = await api.listTopics();
  const essentials = ESSENTIAL_SLUGS
    .map((slug) => allTopics.find((t) => t.slug === slug))
    .filter((t): t is NonNullable<typeof t> => Boolean(t));

  // If the user already gave us a ZIP previously (guest or signed-in), skip
  // straight to topics — no point re-asking.
  let savedZip: string | null = null;
  try {
    const me = await api.getMe();
    savedZip = me?.zipCode ?? null;
  } catch {
    /* not authed / no user yet */
  }

  return (
    <OnboardingWizard
      essentials={essentials}
      totalTopics={allTopics.length}
      initialZip={savedZip}
    />
  );
}
