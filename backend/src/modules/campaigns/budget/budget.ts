import { db, must } from "../../../core/db/db";

/** For display and early messages only. The database triggers make the real decision. */
export const TOTAL_BUDGET = 100_000;

/** What approved campaigns and joining kits have left. The database adds it up, so that no kit is counted twice. */
export async function remainingBudget(exceptCampaign?: string): Promise<number> {
  return TOTAL_BUDGET - Number(await must(db().rpc("committed_budget", { p_except: exceptCampaign ?? null })));
}
