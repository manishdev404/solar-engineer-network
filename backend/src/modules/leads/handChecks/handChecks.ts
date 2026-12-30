import type { handCheckSchema } from "@testabc/shared";
import type { z } from "zod";
import { db, maybe, must } from "../../../core/db/db";

type HandCheck = z.infer<typeof handCheckSchema>;
export type SavedHandCheck = Pick<HandCheck, "businessId" | "outputType" | "aiOutput" | "isCorrect" | "correctValue" | "note">;
interface Row { business_id: string | null; output_type: HandCheck["outputType"]; ai_output: string; is_correct: boolean; correct_value: string | null; note: string | null }

/** Every AI output that a person has judged, once, with the newest answer. */
export async function listHandChecks(): Promise<SavedHandCheck[]> {
  const rows = await must(db().from("hand_checks").select("business_id, output_type, ai_output, is_correct, correct_value, note").order("checked_at", { ascending: false })) as Row[];
  const newest = new Map<string, Row>();
  for (const row of rows) {
    const key = JSON.stringify([row.business_id, row.output_type, row.ai_output]);
    if (!newest.has(key)) newest.set(key, row);
  }
  return [...newest.values()].map((row) => ({ businessId: row.business_id, outputType: row.output_type, aiOutput: row.ai_output, isCorrect: row.is_correct, correctValue: row.correct_value, note: row.note }));
}

/** Another answer for the same output takes the place of the one before, so that nothing is counted twice. */
export async function saveHandCheck({ businessId, outputType, aiOutput, isCorrect, correctValue, note }: HandCheck): Promise<void> {
  const answer = { is_correct: isCorrect, correct_value: isCorrect ? null : correctValue, note, checked_at: new Date().toISOString() };
  const same = db().from("hand_checks").update(answer).eq("output_type", outputType).eq("ai_output", aiOutput);
  const changed = await must((businessId ? same.eq("business_id", businessId) : same.is("business_id", null)).select("id"));
  if (changed.length === 0) await maybe(db().from("hand_checks").insert({ business_id: businessId, output_type: outputType, ai_output: aiOutput, ...answer }));
}
