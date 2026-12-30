import { CHECK_NAMES, type CheckName } from "@testabc/shared";
import { db, maybe, must } from "../../../core/db/db";
import { trustScore } from "./trust/trust";

/** Section 4 of BUILD_PLAN.md. The AI never sees or sets any of these numbers. */
export const WEIGHTS: Record<CheckName, number> = {
  official_list: 30, registration: 25, address: 15, reachable: 15, activity: 15,
};
const MIN_COMPLETED = 60;

export interface CheckRow {
  check_name: CheckName;
  result: "pass" | "fail" | "unknown";
  detail: string;
  checked_by: "ai" | "human";
  checked_at: string;
}
export type Verdict = "strong" | "moderate" | "needs_review" | "not_enough_evidence";
export interface ScoreResult {
  score: number | null;
  verdict: Verdict;
  reasons: string[];
  /** Weight of the passed checks, out of 100. */
  earned: number;
}

function pickCheck(checks: CheckRow[], name: CheckName): CheckRow | undefined {
  const newestFirst = checks.filter((c) => c.check_name === name)
    .sort((a, b) => Date.parse(b.checked_at) - Date.parse(a.checked_at));
  return newestFirst.find((c) => c.checked_by === "human") ?? newestFirst[0];
}

export function scoreBusiness(checks: CheckRow[], conflicts: string[]): ScoreResult {
  let earned = 0;
  let completed = 0;
  const reasons: string[] = [];
  for (const name of CHECK_NAMES) {
    const check = pickCheck(checks, name);
    const weight = WEIGHTS[name];
    if (!check || check.result === "unknown") {
      reasons.push(`${name}: unknown, left out. ${check?.detail ?? "Not checked yet."}`);
      continue;
    }
    completed += weight;
    if (check.result === "pass") earned += weight;
    reasons.push(`${name}: ${check.result}, ${check.result === "pass" ? weight : 0} of ${weight}. ${check.detail}`);
  }
  reasons.push(...conflicts.map((conflict) => `Needs review: ${conflict}`));

  if (completed < MIN_COMPLETED) {
    reasons.push(`Completed checks weigh ${completed}; at least ${MIN_COMPLETED} is needed for a score.`);
    return { score: null, verdict: "not_enough_evidence", reasons, earned };
  }
  const score = Math.round((earned / completed) * 100);
  reasons.push(`Score: ${earned} earned / ${completed} completed x 100 = ${score}.`);
  if (conflicts.length > 0 || score < 50) return { score, verdict: "needs_review", reasons, earned };
  return { score, verdict: score >= 75 ? "strong" : "moderate", reasons, earned };
}

export async function rescore(businessId: string): Promise<ScoreResult> {
  const business = await must(db().from("businesses")
    .select("review_reasons, phone, email, address, district, state, pincode, website, gstin").eq("id", businessId).single());
  const checks: CheckRow[] = await must(db().from("checks")
    .select("check_name, result, detail, checked_by, checked_at").eq("business_id", businessId));
  const result = scoreBusiness(checks, business.review_reasons);
  const { trust, reason } = trustScore(business, result.earned, business.review_reasons.length);
  const { earned: _earned, ...history } = { ...result, reasons: [reason, ...result.reasons] };
  await maybe(db().from("score_history").insert({ business_id: businessId, ...history }));
  await maybe(db().from("businesses").update({
    latest_score: result.score, latest_verdict: result.verdict, trust_score: trust, updated_at: new Date().toISOString(),
  }).eq("id", businessId));
  return result;
}

const AT_ONCE = 50;
/** Leads that were scored before the trust score existed get theirs from the checks they already have. */
export async function addMissingTrust(): Promise<void> {
  const rows = await must(db().from("businesses").select("id").not("latest_verdict", "is", null)
    .is("trust_score", null).is("merged_into", null).limit(AT_ONCE));
  for (const { id } of rows) await rescore(id);
}
