"use client";
import { useState } from "react";
import { QuizForm } from "./quiz-form";
import { DescribeYourself } from "./describe-yourself";
import { SwipeQuiz } from "./swipe-quiz";
import { Icon } from "@/components/Icon";

interface Topic {
  id: string;
  slug: string;
  title: string;
  description: string;
  leftAnchor: string;
  rightAnchor: string;
}

type Tab = "swipe" | "describe" | "sliders";
interface ExistingPref { topicId: string; stance: number; weight: number; dealbreaker?: boolean }

export function QuizTabs({ topics, existing = [] }: { topics: Topic[]; existing?: ExistingPref[] }) {
  // If they already have stances on file, default to the sliders tab so
  // they immediately see and can tweak what's saved. Otherwise default to
  // the swipe quiz — fastest on-ramp for new users.
  const [tab, setTab] = useState<Tab>(existing.length > 0 ? "sliders" : "swipe");
  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <TabBtn active={tab === "swipe"} onClick={() => setTab("swipe")} icon="bolt">
          Quick swipe
        </TabBtn>
        <TabBtn active={tab === "describe"} onClick={() => setTab("describe")} icon="sparkles">
          Describe
        </TabBtn>
        <TabBtn active={tab === "sliders"} onClick={() => setTab("sliders")} icon="checklist">
          Sliders
        </TabBtn>
      </div>
      {tab === "swipe"
        ? <SwipeQuiz topics={topics} />
        : tab === "describe"
          ? <DescribeYourself topics={topics} />
          : <QuizForm topics={topics} existing={existing} />}
    </div>
  );
}

function TabBtn({
  active, onClick, icon, children,
}: {
  active: boolean; onClick: () => void; icon: "sparkles" | "checklist" | "bolt"; children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={
        "flex flex-1 items-center justify-center gap-1.5 rounded-2xl px-3 py-2.5 text-sm font-medium transition " +
        (active ? "bg-accent text-white shadow-pop" : "bg-surface text-muted border border-border")
      }
    >
      <Icon name={icon} size={16} /> {children}
    </button>
  );
}
