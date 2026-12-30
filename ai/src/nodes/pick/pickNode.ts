import { type Audience, AUDIENCE_CLASSES, AUDIENCE_LABELS } from "@testabc/shared";
import { backend } from "../../core/backendClient/backendClient";
import { logger } from "../../core/log/log";
import type { State, Update } from "../../graph/state/state";

/** "Needs review: 5, Data missing: 2" */
export const leftOut = ({ classes }: Audience): string =>
  AUDIENCE_CLASSES.filter((one) => one !== "chosen" && classes[one] > 0).map((one) => `${AUDIENCE_LABELS[one]}: ${classes[one]}`).join(", ");

export async function pickNode({ runId, currentPlan }: State): Promise<Update> {
  if (!currentPlan) throw new Error("There is no plan");
  const { picked, audience } = await backend.pick(runId);
  const log = logger(runId, "pick");
  const others = leftOut(audience);
  if (picked === 0) {
    const stopReason = audience.total === 0
      ? `No solar company was found in ${audience.place}. Try a district nearby, or add a list for it.`
      : `None of the ${audience.total} companies of ${audience.place} is ready for this goal. ${others}.`;
    await log("failed", stopReason, { detail: { audience } });
    return { stopReason };
  }
  const isShort = audience.asked !== null && picked < audience.asked;
  await log("ok", `${isShort ? `Only ${picked} of the ${audience.asked} you asked for are ready` : `Chose the best ${picked}`}, out of ${audience.total} companies in ${audience.place}, best trust score first${others ? `. ${others}` : ""}`,
    { detail: { audience } });
  return { stopReason: null };
}
