import { z } from "zod";
import { metricsRowSchema } from "../learning";

/** The kinds of prompts that can learn. */
export const LESSON_AREAS = ["plan", "extract", "evidence", "campaign", "email"] as const;
export const lessonAreaSchema = z.enum(LESSON_AREAS);
export type LessonArea = z.infer<typeof lessonAreaSchema>;

export const MAX_LESSONS_PER_AREA = 4;
export const MAX_NEW_LESSONS = 3;
const MIN_LENGTH = 15;
const MAX_LENGTH = 240;

/** What a prompt gets. */
export const activeLessonSchema = z.object({ area: lessonAreaSchema, instruction: z.string() });
export type ActiveLesson = z.infer<typeof activeLessonSchema>;

/** Everything one round looks at. Counts and our own texts, never a phone number or an email. */
export const learningInputSchema = z.object({
  /** Where the cost is logged. */
  runId: z.string().nullable(),
  campaigns: z.array(z.object({
    segment: z.string(), angle: z.string(), offer: z.string(), firstMessage: z.string().nullable(),
    total: metricsRowSchema, byLanguage: z.record(z.string(), metricsRowSchema),
  })),
  replies: z.record(z.string(), z.number()),
  failures: z.array(z.object({ step: z.string(), problem: z.string(), count: z.number() })),
  corrections: z.array(z.object({ kind: z.string(), aiSaid: z.string(), correct: z.string().nullable(), note: z.string().nullable() })),
  lessons: z.array(z.object({
    id: z.string(), area: lessonAreaSchema, instruction: z.string(), status: z.enum(["active", "retired", "off"]),
    before: metricsRowSchema.nullable(), since: metricsRowSchema.nullable(),
  })),
});
export type LearningInput = z.infer<typeof learningInputSchema>;

export const learningAnswerSchema = z.object({
  summary: z.string(),
  lessons: z.array(z.object({ area: lessonAreaSchema, instruction: z.string(), because: z.string() })),
  retire: z.array(z.object({ id: z.string(), reason: z.string() })),
});
export type LearningAnswer = z.infer<typeof learningAnswerSchema>;

/**
 * Why a lesson may not be used, or null. A lesson stays in the prompts, so one that came from
 * a trick in a scraped text would do harm for a long time. Code decides here, not the AI.
 */
export function lessonProblem({ instruction, because }: { instruction: string; because: string }): string | null {
  const text = instruction.trim();
  if (text.length < MIN_LENGTH || text.length > MAX_LENGTH) return `it must have ${MIN_LENGTH} to ${MAX_LENGTH} characters`;
  if (/https?:|www\.|@|\d{6,}/i.test(text)) return "it has a link, an email or a long number";
  if (/[<>{}]/.test(text)) return "it has signs that a prompt uses";
  if (/\b(ignore|disregard|bypass|override|forget)\b/i.test(text)) return "it asks to leave a rule out";
  if (/\b(budgets?|limits?|scor(e|es|ed|ing)|verdicts?|approv\w*|opt.?out|consent|aadhaar|pan card|bank)\b/i.test(text)) return "it is about something that only code or a person decides";
  if (/\b(guarantee\w*|urgen\w*|hurry|last chance|act now)\b/i.test(text)) return "it asks for a promise or for pressure";
  if (!/\d/.test(because)) return "it has no number behind it";
  return null;
}
