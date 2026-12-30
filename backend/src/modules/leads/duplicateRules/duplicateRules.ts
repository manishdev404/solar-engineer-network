/** Section 5 of BUILD_PLAN.md as plain functions, so the rules can be tested without a database. */
import { phonesIn } from "@testabc/shared";

export interface Candidate {
  business_id: string;
  reason: "same_gstin" | "same_phone" | "same_email";
  /** How much the names look alike, from 0 to 1. */
  score: number;
  gstin: string | null;
}

export type Decision =
  | { action: "merge"; into: string }
  | { action: "create"; candidates: { id: string; reason: string; score: number }[] };

export const SIMILAR_NAME = 0.45;
export const PHONE_REASON = "same phone, different name";
export const EMAIL_REASON = "same email, different name";
export const GSTIN_REASON = "same phone or email, different GSTIN";
/** Reasons that a person clears by saying that two records are different companies. */
export const CONTACT_REASONS: readonly string[] = [PHONE_REASON, EMAIL_REASON, GSTIN_REASON];

/**
 * Is this entry one of the companies we know? A company has offices in several districts and wins contracts in many places,
 * so the same phone or email with a similar name is enough, wherever it is.
 * Only the GSTIN, the phone and the email count. A similar name alone means two companies, and no AI is asked.
 * With the same phone or email but another name or GSTIN, both are kept and a person decides.
 */
export function decide(incoming: { gstin: string | null }, candidates: Candidate[]): Decision {
  const sameGstin = candidates.find((c) => c.reason === "same_gstin");
  if (sameGstin) return { action: "merge", into: sameGstin.business_id };

  const bothGstinsDiffer = (c: Candidate) =>
    incoming.gstin !== null && c.gstin !== null && incoming.gstin !== c.gstin;

  const sameContact = candidates.find((c) => c.score >= SIMILAR_NAME && !bothGstinsDiffer(c));
  if (sameContact) return { action: "merge", into: sameContact.business_id };

  return {
    action: "create",
    candidates: candidates.map((c) => {
      const otherName = c.reason === "same_phone" ? PHONE_REASON : EMAIL_REASON;
      return { id: c.business_id, reason: c.score < SIMILAR_NAME ? otherName : GSTIN_REASON, score: c.score };
    }),
  };
}

export const PHONE_CONFLICT = "phone conflict";
/** A company has several numbers. Two sources agree when one number is in both, whichever is written first. */
export function sharesPhone(cell: string | null, known: (string | null)[]): boolean {
  const numbers = new Set(known.flatMap(phonesIn));
  return phonesIn(cell).some((phone) => numbers.has(phone));
}

const CONFLICT_FIELDS = ["gstin", "phone", "pincode"] as const;

/** Fills empty fields only. A different value is reported, never written over the old one. */
export function fillEmpty(
  existing: Record<string, unknown>, incoming: Record<string, unknown>,
): { changes: Record<string, unknown>; conflicts: string[] } {
  const changes: Record<string, unknown> = {};
  const conflicts: string[] = [];
  for (const [field, value] of Object.entries(incoming)) {
    if (value === null || value === undefined) continue;
    const old = existing[field];
    if (old === null || old === undefined) changes[field] = value;
    else if (old !== value && (CONFLICT_FIELDS as readonly string[]).includes(field)) {
      conflicts.push(`${field} conflict`);
    }
  }
  return { changes, conflicts };
}
