import { findDistrict, planSchema, STATES } from "@testabc/shared";
import { z } from "zod";
import { backend } from "../../core/backendClient/backendClient";
import { logger } from "../../core/log/log";
import { callStructured } from "../../core/model/model";
import type { State, Update } from "../../graph/state/state";
import { answerSchema, checkGoal, saysNear } from "./checkGoal/checkGoal";
import { nearbyPrompt, planPrompt } from "./plan.prompt";

/** The map is the same for every goal, so an answer without neighbours is only a slip. A second one is not worth stopping for. */
async function askNearby(runId: string, districts: string[], stateName: string | null): Promise<string[]> {
  const state = STATES.find((name) => name === stateName);
  if (!state || districts.length === 0) return [];
  try {
    const answer = await callStructured({
      tier: "smart", prompt: nearbyPrompt(districts, state), schema: z.object({ districts: z.array(z.string()) }), runId, node: "plan", area: "plan",
    });
    return [...new Set(answer.districts.flatMap((name) => findDistrict(state, name) ?? []))].filter((name) => !districts.includes(name)).slice(0, 6);
  } catch {
    return [];
  }
}

export async function planNode({ runId, goal, chosen = null }: State): Promise<Update> {
  const log = logger(runId, "plan");
  const sources = await backend.datasets();
  const answer = await callStructured({ tier: "smart", prompt: planPrompt(goal, sources, chosen), schema: answerSchema, runId, node: "plan", area: "plan" });
  const checked = checkGoal(goal, answer, chosen !== null);
  if ("problem" in checked) {
    await log("failed", checked.problem);
    return { stopReason: checked.problem };
  }
  const { districts, state: stateName } = checked.plan;
  const nearby = checked.plan.nearby.length === 0 && saysNear(goal) ? await askNearby(runId, districts, stateName) : checked.plan.nearby;
  const known = new Set(sources.map((source) => source.id));
  const plan = planSchema.parse({
    ...checked.plan, nearby, businessTypes: answer.businessTypes, reasoning: answer.reasoning, searchQueries: answer.searchQueries.slice(0, 4),
    sourceIds: chosen ? [] : [...new Set(answer.sourceIds)].filter((id) => known.has(id)),
  });
  await backend.updateRun(runId, { plan });
  if (plan.notUsed) await log("skipped", `This part of the goal cannot be used: ${plan.notUsed}`);
  const place = [plan.districts.join(", "), plan.state].filter(Boolean).join(", ");
  const notes = sources.map((source) => ({
    source: source.name, chosen: plan.sourceIds.includes(source.id),
    reason: answer.sourceNotes.find((note) => note.id === source.id)?.reason ?? "no reason given",
  }));
  await log("ok", chosen ? `Use ${plan.allReady ? "every ready company" : `the best ${plan.count}`} of ${chosen}${place && `, in ${place}`}`
    : `Find ${plan.count}${plan.reliable ? " reliable companies" : ""} in ${place}, from ${plan.sourceIds.length} of ${sources.length} lists. ${plan.reasoning}`,
  { detail: { plan, ...(!chosen && { sources: notes }) } });
  return { currentPlan: plan, stopReason: null };
}
