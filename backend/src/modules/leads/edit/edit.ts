import { type EditableField, type FieldEdit, type LeadEdit, placeOfPincode, realState } from "@testabc/shared";
import { audit, db, DbError, maybe, must } from "../../../core/db/db";
import { AppError } from "../../../core/errors/errors";
import { cleanGstin, cleanPhone, cleanWebsite, GSTIN_TAKEN } from "../clean/clean";
import { EMAIL_REASON, PHONE_REASON } from "../duplicateRules/duplicateRules";
import { findCandidates } from "../matching/matching";
import { normalizeName, normalizePlace } from "../normalize/normalize";
import { addReviewReason, rescoreIfScored } from "../service/leads.service";

type Row = Record<string, unknown>;
const EDITED = "edit_lead";
const REGISTERED = "register";

function stateOf(value: string | null): string | null {
  const state = realState(value);
  if (value && !state) throw new AppError(400, "BAD_STATE", "Choose a state from the list.");
  return state;
}

function clean(edit: LeadEdit): Row {
  const checks: Partial<Record<EditableField, (value: string | null) => string | null>> = {
    phone: cleanPhone, gstin: cleanGstin, website: cleanWebsite, state: stateOf, registered_state: stateOf, district: normalizePlace,
  };
  return Object.fromEntries(Object.entries(edit).filter(([, value]) => value !== undefined)
    .map(([field, value]) => [field, checks[field as EditableField]?.(value as string | null) ?? (field in checks ? null : value)]));
}

/** The new phone or email can be the one of another company. Nothing is merged here: a person decides. */
async function noteSameContacts(id: string, name: string, changed: Row): Promise<void> {
  const known = { gstin: null, phone: (changed.phone as string) ?? null, email: (changed.email as string) ?? null, district: null, pincode: null };
  if (!known.phone && !known.email) return;
  for (const other of await findCandidates(name, known)) {
    if (other.business_id === id) continue;
    const [a, b] = [id, other.business_id].sort();
    const reason = other.reason === "same_phone" ? PHONE_REASON : EMAIL_REASON;
    // Gives a row only when this pair is new, so a pair that a person has judged already is not asked again.
    const added = await must(db().from("duplicate_candidates").upsert({ business_a: a, business_b: b, similarity: other.score, reason },
      { onConflict: "business_a,business_b", ignoreDuplicates: true }).select("id"));
    if (added.length === 0) continue;
    await addReviewReason(id, reason);
    await addReviewReason(other.business_id, reason);
  }
}

/** A person corrects the details of a company. The old values stay in the audit log, and the sources stay as they were read. */
export async function editLead(id: string, edit: LeadEdit, actor: string): Promise<void> {
  const lead = await maybe(db().from("businesses").select("*").eq("id", id).is("merged_into", null).maybeSingle());
  if (!lead) throw new AppError(404, "NOT_FOUND", "Business not found.");
  const changed = Object.fromEntries(Object.entries(clean(edit)).filter(([field, value]) => JSON.stringify(value) !== JSON.stringify(lead[field])));
  if (Object.keys(changed).length === 0) return;

  const { pincode, state } = { ...lead, ...changed };
  const place = pincode && state && ("pincode" in changed || "state" in changed) ? placeOfPincode(pincode) : null;
  if (place && place.state !== state) throw new AppError(400, "WRONG_PLACE", `The PIN code ${pincode} is in ${place.state}, not in ${state}.`);

  // The person has settled what the sources disagreed on, but only for the fields they changed.
  const reasons = (lead.review_reasons as string[]).filter((reason) => !Object.keys(changed).some((field) => reason === `${field} conflict`));
  try {
    await maybe(db().from("businesses").update({
      ...changed, ...(changed.name !== undefined && { name_normalized: normalizeName(String(changed.name)) }),
      review_reasons: reasons, needs_review: reasons.length > 0, updated_at: new Date().toISOString(),
    }).eq("id", id));
  } catch (error) {
    if (error instanceof DbError && error.message.includes("businesses_gstin_live")) throw GSTIN_TAKEN;
    throw error;
  }
  const before = Object.fromEntries(Object.keys(changed).map((field) => [field, lead[field]]));
  await audit(actor, EDITED, "business", id, { before, after: changed });

  if (changed.email) {
    // The approval was for the old address, so a person looks at the draft again.
    const draft = await maybe(db().from("lead_emails").update({ address: changed.email, approved_at: null, approved_by: null })
      .eq("business_id", id).is("sent_at", null).select("id").maybeSingle());
    if (draft) await maybe(db().from("businesses").update({ email_step: "to_check" }).eq("id", id));
  }
  // The leaderboard shows a partner in its own district.
  if (changed.district && lead.closed_as === "success") await maybe(db().from("members").update({ district: changed.district }).eq("business_id", id));
  if (!lead.is_test) await noteSameContacts(id, normalizeName(String(changed.name ?? lead.name)), changed);
  await rescoreIfScored(id);
}

/** For each field the last value that a person of our team or the company itself has given. */
export async function editsOf(id: string): Promise<Partial<Record<EditableField, FieldEdit>>> {
  const rows = await must(db().from("audit_log").select("action, detail, created_at").eq("entity", "business").eq("entity_id", id)
    .in("action", [EDITED, REGISTERED]).order("id"));
  const edits: Record<string, FieldEdit> = {};
  for (const { action, detail, created_at: at } of rows) {
    for (const [field, value] of Object.entries((detail as { after?: Row }).after ?? {})) edits[field] = { value, by: action === EDITED ? "staff" : "company", at };
  }
  return edits;
}
