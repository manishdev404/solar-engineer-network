import type { LessonArea, MetricsRow } from "@testabc/shared";

export interface DatedResult { createdAt: string; total: MetricsRow }

function sumOf(results: DatedResult[]): MetricsRow | null {
  if (results.length === 0) return null;
  const sum: MetricsRow = { sent: 0, opened: 0, joined: 0, ignored: 0, optedOut: 0 };
  for (const { total } of results) for (const key of Object.keys(sum) as (keyof MetricsRow)[]) sum[key] += total[key];
  return sum;
}

/** The results of campaigns written before and after a lesson. Only campaign lessons change campaigns. */
export function effectOf(lesson: { area: LessonArea; created_at: string }, results: DatedResult[]) {
  if (lesson.area !== "campaign") return { before: null, since: null };
  const learnedAt = Date.parse(lesson.created_at);
  return {
    before: sumOf(results.filter(({ createdAt }) => Date.parse(createdAt) < learnedAt)),
    since: sumOf(results.filter(({ createdAt }) => Date.parse(createdAt) >= learnedAt)),
  };
}
