import { planSchema } from "@testabc/shared";
import { db, maybe } from "../../../core/db/db";
import { AppError } from "../../../core/errors/errors";
import { addStep, getRun, updateRun } from "../../runs/service/runs.service";
import { pickBest } from "../audience/audience";

/**
 * "Continue with the current data": a person ends a failed goal with the companies that we have. No AI is asked and nothing is fetched.
 * If none fits the goal, the wishes for proof, a website or a GSTIN are dropped. Companies with missing data, with an open review,
 * that said no or that are in another campaign are still never used.
 */
export async function useCurrentData(id: string): Promise<void> {
  const run = await getRun(id);
  const plan = planSchema.safeParse(run.plan).data;
  if (!plan) throw new AppError(409, "NO_PLAN", "This goal stopped before it had a plan, so there is nothing to continue with.");
  if (run.status !== "failed") throw new AppError(409, "NOT_FAILED", "Only a failed goal can be continued with the current data.");

  let { picked } = await pickBest(id);
  const relaxed = picked === 0 && (plan.reliable || plan.needs.length > 0);
  if (relaxed) {
    await updateRun(id, { plan: { ...plan, reliable: false, needs: [] } });
    ({ picked } = await pickBest(id));
    if (picked === 0) await updateRun(id, { plan });
  }
  if (picked === 0) throw new AppError(409, "NOBODY_READY", "No company of this place is free and complete, so there is nothing to continue with. Look at the numbers below for the reasons.");

  // The status filter lets only one of two clicks through.
  const mine = await maybe(db().from("runs").update({ status: "completed", error: null, finished_at: new Date().toISOString() })
    .eq("id", id).eq("status", "failed").select("id").maybeSingle());
  if (!mine) throw new AppError(409, "ALREADY_RUNNING", "This goal was started again a moment ago.");
  await addStep(id, {
    node: "pick", tool: null, status: "ok", detail: {}, model: null, tokensIn: 0, tokensOut: 0, costUsd: 0, durationMs: null,
    summary: `A person continued with the current data: ${picked} ${picked === 1 ? "company" : "companies"}${relaxed ? ", also without enough proof or a wish of the goal" : ""}`,
  });
}
