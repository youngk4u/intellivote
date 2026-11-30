import { api } from "@/lib/api";
import { QuizTabs } from "./quiz-tabs";
import { Icon } from "@/components/Icon";

export const dynamic = "force-dynamic";

export default async function QuizPage() {
  const topics = await api.listTopics();

  // Returning users: load whatever they already saved so the form shows
  // it instead of resetting to blank sliders.
  let existing: { topicId: string; stance: number; weight: number; dealbreaker: boolean }[] = [];
  try {
    const prefs = await api.getPreferences();
    existing = prefs.map((p) => ({ topicId: p.topicId, stance: p.stance, weight: p.weight, dealbreaker: p.dealbreaker }));
  } catch {
    /* unauthed or empty — fine; the form starts blank */
  }

  return (
    <div className="space-y-5">
      <header className="ivCard p-5">
        <span className="grid h-12 w-12 place-items-center rounded-2xl bg-accentSoft text-accent">
          <Icon name="sparkles" size={22} />
        </span>
        <h1 className="mt-3 text-xl font-semibold">Tell us what matters to you</h1>
        <p className="mt-1 text-sm text-muted">
          Two ways to set your preferences. Describe yourself in your own words and our matcher will
          extract your stances, or move sliders directly. Topics you skip are not counted.
        </p>
        {existing.length > 0 && (
          <p className="mt-2 text-xs text-good">
            <Icon name="checklist" size={12} className="-mt-0.5 inline" /> {existing.length} stance
            {existing.length === 1 ? "" : "s"} already saved — edit any below.
          </p>
        )}
      </header>
      <QuizTabs topics={topics} existing={existing} />
    </div>
  );
}
