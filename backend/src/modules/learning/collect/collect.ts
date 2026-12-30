import type { LearningInput, LessonArea, MetricsRow, Reward, Template } from "@testabc/shared";
import { db, must } from "../../../core/db/db";
import { MEMBER_COLUMNS, type MemberRow, offerText, resultsOf } from "../../campaigns/metrics/metrics";
import { effectOf } from "../effect/effect";
import { type FailedStep, groupFailures } from "../failures/failures";

const MAX_CAMPAIGNS = 20;
const MAX_RUNS = 20;
const MAX_STEPS = 1000;
const MAX_CORRECTIONS = 20;
const MAX_TEXT = 300;

export interface Lesson {
  id: string; area: LessonArea; instruction: string; because: string; signal: string;
  status: "active" | "retired" | "off"; status_reason: string | null; created_at: string;
}
export interface CampaignResult {
  runId: string | null; createdAt: string; segment: string; angle: string; offer: string; firstMessage: string | null;
  total: MetricsRow; byLanguage: Record<string, MetricsRow>;
}

export const allLessons = async (): Promise<Lesson[]> =>
  must(db().from("lessons").select("*").order("created_at", { ascending: false }).limit(200));

/** The newest campaigns that reached testers, with what the testers did. */
export async function campaignResults(): Promise<CampaignResult[]> {
  const rows = (await must(db().from("campaigns")
    .select(`run_id, created_at, segment_name, angle, rewards, campaign_templates(language, kind, body), campaign_members(${MEMBER_COLUMNS})`)
    .eq("status", "sent").order("created_at", { ascending: false }).limit(MAX_CAMPAIGNS))) as unknown as {
      run_id: string | null; created_at: string; segment_name: string; angle: string; rewards: Reward[];
      campaign_templates: Template[]; campaign_members: MemberRow[];
    }[];
  return rows.map((row) => {
    const { total, byLanguage } = resultsOf(row.campaign_members);
    return {
      runId: row.run_id, createdAt: row.created_at, segment: row.segment_name, angle: row.angle, offer: offerText(row.rewards),
      firstMessage: row.campaign_templates.find((one) => one.language === "en" && one.kind === "first")?.body ?? null, total, byLanguage,
    };
  }).filter(({ total }) => total.sent > 0);
}

async function countReplies(): Promise<Record<string, number>> {
  const rows = await must(db().from("lead_emails").select("response").eq("direction", "in").limit(MAX_STEPS));
  const counts: Record<string, number> = {};
  for (const { response } of rows) if (response) counts[response] = (counts[response] ?? 0) + 1;
  return counts;
}

/** Failures of the runs that ended after `since`. A run that still works may heal itself. */
async function newFailures(since: string): Promise<LearningInput["failures"]> {
  const runs = await must(db().from("runs").select("id").gt("finished_at", since).order("finished_at", { ascending: false }).limit(MAX_RUNS));
  if (runs.length === 0) return [];
  const steps = await must(db().from("run_steps").select("node, status, summary, detail")
    .in("run_id", runs.map((run) => run.id)).in("status", ["failed", "skipped"]).order("id", { ascending: false }).limit(MAX_STEPS));
  return groupFailures(steps as FailedStep[]);
}

async function newCorrections(since: string): Promise<LearningInput["corrections"]> {
  const rows = await must(db().from("hand_checks").select("output_type, ai_output, correct_value, note")
    .eq("is_correct", false).gt("checked_at", since).order("checked_at", { ascending: false }).limit(MAX_CORRECTIONS));
  const short = (text: string | null) => text?.slice(0, MAX_TEXT) ?? null;
  return rows.map((row) => ({ kind: row.output_type, aiSaid: short(row.ai_output) ?? "", correct: short(row.correct_value), note: short(row.note) }));
}

/** Everything one learning round looks at. */
export async function collect(since: string): Promise<LearningInput> {
  const [campaigns, replies, failures, corrections, lessons] = await Promise.all([
    campaignResults(), countReplies(), newFailures(since), newCorrections(since), allLessons(),
  ]);
  return {
    runId: campaigns[0]?.runId ?? null,
    campaigns: campaigns.map(({ runId: _runId, createdAt: _createdAt, ...rest }) => rest),
    replies, failures, corrections,
    lessons: lessons.map((lesson) => ({
      id: lesson.id, area: lesson.area, instruction: lesson.instruction, status: lesson.status, ...effectOf(lesson, campaigns),
    })),
  };
}
