"use client";
import { LESSON_AREAS, type LessonArea } from "@testabc/shared";
import { ErrorText } from "@/components/ErrorText/ErrorText";
import { KeptDetails } from "@/components/KeptDetails/KeptDetails";
import { Loading } from "@/components/Loading/Loading";
import { api } from "@/lib/api/api";
import { useAction } from "@/lib/useAction/useAction";
import { useKeptInMemory } from "@/lib/useKept/useKept";
import { useLoad } from "@/lib/useLoad/useLoad";
import { LessonCard } from "../LessonCard/LessonCard";
import { RoundList } from "../RoundList/RoundList";

const AREA_NAMES: Record<LessonArea, string> = {
  campaign: "Writing campaigns", email: "Writing emails", plan: "Planning a goal", extract: "Reading companies from pages and lists", evidence: "Finding proof of activity",
};

export function LearningView() {
  const { data, error, reload } = useLoad("learning", api.learning);
  const { busy, error: problem, run } = useAction("learning.run");
  const [message, setMessage] = useKeptInMemory<string | null>("learning.message", null);
  if (!data) return <Loading error={error} />;
  const active = data.lessons.filter((lesson) => lesson.status === "active");
  const others = data.lessons.filter((lesson) => lesson.status !== "active");
  return (
    <>
      <h1>Learning</h1>
      <p className="muted">The AI looks at what testers did, at replies, at failures and at your corrections, and adds short lessons to its own prompts. This happens by itself within a few minutes. Budgets, scores and approvals never change this way.</p>
      <button className="primary" disabled={busy} onClick={() => void run(async () => {
        setMessage(null);
        setMessage((await api.learnNow()).message);
        await reload();
      })}>{busy ? "Learning…" : "Learn now"}</button>
      {message && <p>{message}</p>}
      <ErrorText>{problem ?? error}</ErrorText>
      <h2>Lessons in use ({active.length})</h2>
      {active.length === 0 && <p className="muted">None yet. Send an approved campaign to a test entry, or mark an AI output as wrong.</p>}
      {LESSON_AREAS.filter((area) => active.some((lesson) => lesson.area === area)).map((area) => (
        <section key={area}>
          <h2>{AREA_NAMES[area]}</h2>
          {active.filter((lesson) => lesson.area === area).map((lesson) => <LessonCard key={lesson.id} lesson={lesson} reload={reload} />)}
        </section>
      ))}
      {others.length > 0 && <KeptDetails name="learning.others" title={`Not in use (${others.length})`}>{others.map((lesson) => <LessonCard key={lesson.id} lesson={lesson} reload={reload} />)}</KeptDetails>}
      <RoundList rounds={data.rounds} />
    </>
  );
}
