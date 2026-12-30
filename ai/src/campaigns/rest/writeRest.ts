import type { restRequestSchema, Template } from "@testabc/shared";
import type { z } from "zod";
import { backend } from "../../core/backendClient/backendClient";
import { setSpent } from "../../core/model/model";
import { translateEmail } from "../../emails/translateEmail/translateEmail";

/**
 * The first email of a chosen version, in English as it was chosen and in the language of the state. No follow-up is
 * written here: what it has to say depends on what the company answers.
 */
export async function writeRest({ runId, base: { subject, body }, language }: z.infer<typeof restRequestSchema>): Promise<Template[]> {
  if (runId) setSpent(runId, (await backend.context(runId)).costUsd);
  return [{ language: "en", kind: "first", subject, body }, { language, kind: "first", ...await translateEmail({ subject, body }, language) }];
}
