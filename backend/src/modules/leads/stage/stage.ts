import { FAILURE_STAGES, LEAD_STAGES, type LeadMove, REQUIRED_FIELDS, type Stage, stageOf } from "@testabc/shared";
import { audit, db, maybe } from "../../../core/db/db";
import { AppError } from "../../../core/errors/errors";
import { rescore } from "../scoring/scoring";

const OPEN = "emailed_at.is.null,closed_as.is.null,opted_out_at.is.null";
const COMPLETE = REQUIRED_FIELDS.map((field) => `${field}.not.is.null`).join(",");

const SCORED = `${OPEN},${COMPLETE},latest_verdict.not.is.null`;
const CONTACTED = "emailed_at.not.is.null,closed_as.is.null,opted_out_at.is.null";

/** The rules of stageOf as PostgREST filters, so that the database can page and sort. */
const CLAUSES: Record<Stage, string> = {
  incomplete: `and(${OPEN},or(${REQUIRED_FIELDS.map((field) => `${field}.is.null`).join(",")}))`,
  data_extracted: `and(${OPEN},${COMPLETE},latest_verdict.is.null)`,
  needs_review: `and(${SCORED},needs_review.is.true)`,
  ready: `and(${SCORED},needs_review.is.false,email_step.is.null)`,
  email_draft: `and(${SCORED},needs_review.is.false,email_step.eq.to_check)`,
  email_approved: `and(${SCORED},needs_review.is.false,email_step.eq.approved)`,
  email_sent: `and(${CONTACTED},responded_at.is.null)`,
  replied: `and(${CONTACTED},responded_at.not.is.null)`,
  closed_success: "and(closed_as.eq.success,opted_out_at.is.null)",
  closed_declined: "closed_as.eq.declined,opted_out_at.not.is.null",
};
export const stageClause = (stages: readonly Stage[]) => stages.map((stage) => CLAUSES[stage]).join(",");

const CLOSED: Stage[] = ["closed_success", "closed_declined"];
const OPEN_STAGES = [...FAILURE_STAGES, ...LEAD_STAGES].filter((stage) => !CLOSED.includes(stage));

/** A person records what happened: the data was checked, the company joined us, or it said no. This never sends a message. */
export async function moveLead(id: string, to: LeadMove, actor: string): Promise<void> {
  const lead = await maybe(db().from("businesses").select("*").eq("id", id).is("merged_into", null).maybeSingle());
  if (!lead) throw new AppError(404, "NOT_FOUND", "Business not found.");
  if (lead.opted_out_at) throw new AppError(409, "OPTED_OUT", "This business has opted out, so the lead stays closed.");
  const from = stageOf(lead);
  const allowed: Record<LeadMove, Stage[]> = {
    reviewed: ["needs_review"], closed_success: OPEN_STAGES, closed_declined: OPEN_STAGES, reopen: CLOSED,
  };
  if (!allowed[to].includes(from)) throw new AppError(409, "WRONG_STAGE", "This lead is not at the right step for that. Reload the page.");
  const now = new Date().toISOString();
  const change = {
    reviewed: { needs_review: false, review_reasons: [] },
    closed_success: { closed_as: "success", closed_at: now },
    closed_declined: { closed_as: "declined", closed_at: now },
    reopen: { closed_as: null, closed_at: null },
  }[to];
  await maybe(db().from("businesses").update({ ...change, updated_at: now }).eq("id", id));
  await audit(actor, "move_lead", "business", id, { from, to, ...(to === "reviewed" && { reasons: lead.review_reasons }) });
  // The reasons counted against the score, so it is worked out again without them.
  if (to === "reviewed") await rescore(id);
}
