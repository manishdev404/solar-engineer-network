import { type ExtractedBusiness, joinMetadata, type LeadDetails, provenPlace, type SaveLead, turns } from "@testabc/shared";
import { audit, db, DbError, maybe, must } from "../../../core/db/db";
import { AppError } from "../../../core/errors/errors";
import { addContract } from "../contracts/contracts";
import { CONTACT_REASONS, decide, fillEmpty, PHONE_CONFLICT, sharesPhone } from "../duplicateRules/duplicateRules";
import { otherValues, unusedValues } from "../leftovers/leftovers";
import { findCandidates, findHalfSaved, findSameEntry, followMerges, joinSameCompany } from "../matching/matching";
import {
  normalizeEmail, normalizeGstin, normalizeName, normalizePhone, normalizePincode,
  normalizePlace, normalizeWebsite,
} from "../normalize/normalize";
import { rescore } from "../scoring/scoring";

export interface SavedLead {
  businessId: string;
  /** "partner": the company has joined us already, and this entry is a new contract of it. So it is not a new lead. */
  outcome: "created" | "merged" | "partner" | "possible_duplicate";
}

function toColumns(b: ExtractedBusiness, googlePlaceId: string | null) {
  // The PIN code or the address proves the state, and often the district, that a list leaves out.
  return provenPlace({
    gstin: normalizeGstin(b.gstin),
    phone: normalizePhone(b.phone),
    email: normalizeEmail(b.email),
    website: normalizeWebsite(b.website),
    address: b.address?.trim() || null,
    district: normalizePlace(b.district),
    state: normalizePlace(b.state),
    registered_state: normalizePlace(b.registeredState),
    pincode: normalizePincode(b.pincode),
    google_place_id: googlePlaceId,
  });
}

/** Every phone cell of the company's sources, because its own field holds only one number. */
async function phoneCells(id: string): Promise<(string | null)[]> {
  const sources = await must(db().from("business_sources").select("phone:extracted->>phone").eq("business_id", id)) as { phone: string | null }[];
  return sources.map((source) => source.phone);
}

/** Companies are saved at the same time. Two that share a contact or a name can be one company, so the second must see what the first has saved. */
const sameCompany = turns();
const contactKeys = ({ gstin, phone, email }: Pick<ReturnType<typeof toColumns>, "gstin" | "phone" | "email">) =>
  Object.entries({ gstin, phone, email }).flatMap(([field, value]) => (value ? [`${field} ${value}`] : []));
/** Reads a company and writes it back. Two of these at once would lose what one of them has added. */
const sameRow = turns();

const mergeInto = (id: string, b: ExtractedBusiness, columns: ReturnType<typeof toColumns>, metadata: string) =>
  sameRow([id], () => mergeRow(id, b, columns, metadata));

async function mergeRow(id: string, b: ExtractedBusiness, columns: ReturnType<typeof toColumns>, metadata: string) {
  const existing = await must(db().from("businesses").select("*").eq("id", id).single());
  const { changes, conflicts: found } = fillEmpty(existing, columns);
  const samePhone = found.includes(PHONE_CONFLICT) && sharesPhone(b.phone, [existing.phone, ...await phoneCells(id)]);
  const conflicts = found.filter((conflict) => !(samePhone && conflict === PHONE_CONFLICT));
  // The live GSTIN is unique. If another business already has it, a person must look.
  if (changes.gstin) {
    const owner = await maybe(db().from("businesses").select("id").eq("gstin", changes.gstin)
      .is("merged_into", null).maybeSingle());
    if (owner) {
      delete changes.gstin;
      conflicts.push("gstin conflict");
    }
  }
  await maybe(db().from("businesses").update({
    ...changes,
    kind: existing.kind === "unknown" && b.kind ? b.kind : existing.kind,
    services: [...new Set([...existing.services, ...(b.services ?? [])])],
    metadata: joinMetadata(existing.metadata, metadata, otherValues(existing, { ...columns, name: b.name })),
    needs_review: existing.needs_review || conflicts.length > 0,
    review_reasons: [...new Set([...existing.review_reasons, ...conflicts])],
    updated_at: new Date().toISOString(),
  }).eq("id", id));
}

/** Reading a list again adds what was not kept the first time. */
const addMetadata = (id: string, metadata: string): Promise<void> => sameRow([id], async () => {
  const row = await must(db().from("businesses").select("metadata").eq("id", id).single());
  const joined = joinMetadata(row.metadata, metadata);
  if (joined !== row.metadata) await maybe(db().from("businesses").update({ metadata: joined }).eq("id", id));
});

export const addReviewReason = (id: string, reason: string): Promise<void> => sameRow([id], async () => {
  const row = await must(db().from("businesses").select("review_reasons").eq("id", id).single());
  await maybe(db().from("businesses").update({
    needs_review: true, review_reasons: [...new Set([...row.review_reasons, reason])],
  }).eq("id", id));
});

async function addSource(id: string, runId: string, dataSourceId: string | null, b: ExtractedBusiness): Promise<void> {
  await maybe(db().from("business_sources").upsert({
    business_id: id, data_source_id: dataSourceId, run_id: runId,
    source_url: b.sourceUrl, evidence_text: b.evidenceText, extracted: b,
  }, { onConflict: "business_id,source_url", ignoreDuplicates: true }));
}

/** Adds what the map or a website says. Empty fields are filled, and nothing is written over. Returns the company that has it now. */
export async function addDetails(businessId: string, { runId, googlePlaceId, business }: LeadDetails): Promise<string> {
  const columns = toColumns(business, googlePlaceId);
  return sameCompany([`company ${businessId}`, ...contactKeys(columns)], async () => {
    const id = await joinSameCompany(await followMerges(businessId), columns);
    await mergeInto(id, business, columns, joinMetadata(business.metadata, unusedValues(business, columns)));
    await addSource(id, runId, null, business);
    await rescoreIfScored(id);
    return id;
  });
}

/**
 * One entry of a list, or one place of the map. A company we know gets the entry as one more contract.
 * Only a company we do not know becomes a new lead.
 */
export function saveLead(input: SaveLead): Promise<SavedLead> {
  const columns = toColumns(input.business, input.googlePlaceId);
  const name = normalizeName(input.business.name);
  return sameCompany([`name ${name}`, ...contactKeys(columns)], () => saveNow(input, columns, name));
}

async function saveNow(input: SaveLead, columns: ReturnType<typeof toColumns>, name: string): Promise<SavedLead> {
  const b = input.business;
  const services = b.services ?? [];
  const metadata = joinMetadata(b.metadata, unusedValues(b, columns));
  let outcome: SavedLead["outcome"] = "merged";

  const known = await findSameEntry(b);
  let id = known?.id;
  if (id) {
    if (known?.exact) await addMetadata(id, metadata);
    else await mergeInto(id, b, columns, metadata);
  } else {
    const decision = decide(columns, await findCandidates(name, columns));
    if (decision.action === "merge") {
      id = decision.into;
      await mergeInto(id, b, columns, metadata);
    } else {
      id = await findHalfSaved(name) ?? undefined;
      if (id) await mergeInto(id, b, columns, metadata);
      else {
        const created = await must(db().from("businesses").insert({
          ...columns, services, metadata, name: b.name, name_normalized: name, kind: b.kind ?? "unknown",
        }).select("id").single());
        id = created.id as string;
      }
      outcome = decision.candidates.length > 0 ? "possible_duplicate" : "created";
      for (const candidate of decision.candidates) {
        const [a, z] = [id, candidate.id].sort() as [string, string];
        await maybe(db().from("duplicate_candidates").upsert({
          business_a: a, business_b: z, similarity: candidate.score, reason: candidate.reason,
        }, { onConflict: "business_a,business_b", ignoreDuplicates: true }));
        await addReviewReason(id, candidate.reason);
        await addReviewReason(candidate.id, candidate.reason);
      }
    }
  }

  await addSource(id, input.runId, input.dataSourceId, b);
  // A shorter or longer reading of the same entry is not a second contract.
  const isNewEntry = known === null || known.exact;
  if (input.dataSourceId && isNewEntry && await addContract(id, input.runId, input.dataSourceId, b) && outcome === "merged") {
    const company = await must(db().from("businesses").select("closed_as").eq("id", id).single());
    if (company.closed_as === "success") outcome = "partner";
  }
  await maybe(db().from("run_leads").upsert(
    { run_id: input.runId, business_id: id }, { ignoreDuplicates: true }));
  return { businessId: id, outcome };
}

/** Once a person says two records are different, the shared phone or email is explained. */
async function clearContactReasons(id: string): Promise<void> {
  const open = await must(db().from("duplicate_candidates").select("reason")
    .eq("status", "open").in("reason", CONTACT_REASONS).or(`business_a.eq.${id},business_b.eq.${id}`));
  const stillOpen = open.map((one) => one.reason as string);
  const row = await must(db().from("businesses").select("review_reasons").eq("id", id).single());
  const reasons = (row.review_reasons as string[]).filter((reason) => !CONTACT_REASONS.includes(reason) || stillOpen.includes(reason));
  await maybe(db().from("businesses")
    .update({ review_reasons: reasons, needs_review: reasons.length > 0 }).eq("id", id));
}

/** A person says if two records are one company. */
export async function resolveDuplicate(
  duplicateId: string, answer: "same" | "different", actor: string,
): Promise<{ status: string }> {
  const row = await maybe(db().from("duplicate_candidates").select("*").eq("id", duplicateId).maybeSingle());
  if (!row) throw new AppError(404, "NOT_FOUND", "Duplicate not found.");
  if (row.status !== "open") return { status: row.status };

  const pair = await must(db().from("businesses").select("id, merged_into, created_at")
    .in("id", [row.business_a, row.business_b]).order("created_at"));
  const [keep, drop] = pair;
  if (!keep || !drop) throw new AppError(404, "NOT_FOUND", "Business not found.");

  if (answer === "different") {
    await maybe(db().from("duplicate_candidates").update({ status: "different" }).eq("id", duplicateId));
    await audit(actor, "different", "duplicate", duplicateId);
    for (const business of [keep, drop]) {
      await clearContactReasons(business.id);
      await rescoreIfScored(business.id);
    }
    return { status: "different" };
  }

  if (keep.merged_into || drop.merged_into) {
    throw new AppError(409, "ALREADY_MERGED", "One of these records was already merged.");
  }
  try {
    await maybe(db().rpc("merge_businesses", { p_keep: keep.id, p_drop: drop.id, p_actor: actor }));
  } catch (error) {
    if (error instanceof DbError && /NOT_FOUND/.test(error.message)) {
      throw new AppError(409, "ALREADY_MERGED", "One of these records was already merged.");
    }
    throw error;
  }
  await rescoreIfScored(keep.id);
  return { status: "merged" };
}

export async function rescoreIfScored(id: string): Promise<void> {
  const row = await must(db().from("businesses").select("latest_verdict").eq("id", id).single());
  if (row.latest_verdict) await rescore(id);
}
