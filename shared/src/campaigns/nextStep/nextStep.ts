import type { LeadResponse } from "../../emails/email/email";
import type { MemberGroup } from "../memberGroup/memberGroup";

/** What has to happen next with one company, after the first email. */
export const NEXT_STEPS = ["answer", "remind", "reading", "waiting", "not_sent", "closed"] as const;
export type NextStep = (typeof NEXT_STEPS)[number];
export const STEP_LABELS: Record<NextStep, string> = {
  answer: "Answer needed", remind: "No reply yet", reading: "Reading the reply", waiting: "Waiting for them", not_sent: "Not sent yet", closed: "Finished",
};

interface Dated { created_at: string }
/** A follow-up from before their last reply does not answer it, so it must be written again. `sent` is what was said until now. */
export const isOutdated = (draft: Dated, sent: (Dated & { direction: string })[]): boolean =>
  sent.some((one) => one.direction === "in" && Date.parse(one.created_at) > Date.parse(draft.created_at));

export interface SaidEmail { direction: "out" | "in"; response: LeadResponse | null }

/**
 * A follow-up exists only after the first email. A reply is always answered for what it says. Without a reply there is one
 * reminder and no more. `sent` holds what was said until now, oldest first.
 */
export function nextStep({ group, wasSent, sent }: { group: MemberGroup; wasSent: boolean; sent: SaidEmail[] }): NextStep {
  if (group === "joined" || group === "declined") return "closed";
  const last = sent.at(-1);
  if (!last) return wasSent ? "remind" : "not_sent";
  if (last.direction === "in") {
    if (!last.response) return "reading";
    return last.response === "not_interested" ? "closed" : "answer";
  }
  return sent.length === 1 ? "remind" : "waiting";
}
