import { type CampaignMetrics, signalFor, type Suggestion, suggestionSchema } from "@testabc/shared";
import { z } from "zod";
import { backend } from "../../core/backendClient/backendClient";
import { callStructured, setSpent } from "../../core/model/model";
import { learnPrompt } from "./learn.prompt";

const answerSchema = z.object({ suggestions: z.array(suggestionSchema.omit({ signal: true })).min(1).max(3) });

export async function learn(metrics: CampaignMetrics, runId: string | null): Promise<Suggestion[]> {
  if (runId) setSpent(runId, (await backend.context(runId)).costUsd);
  const answer = await callStructured({ tier: "smart", prompt: learnPrompt(metrics), schema: answerSchema, runId, node: "learn" });
  return answer.suggestions.map((suggestion) => ({ ...suggestion, signal: signalFor(metrics.total.sent) }));
}
