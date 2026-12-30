import type { ExtractedBusiness } from "@testabc/shared";
import { db, maybe, must } from "../../../core/db/db";
import { type Candidate, decide, SIMILAR_NAME } from "../duplicateRules/duplicateRules";

interface Known { gstin: string | null; phone: string | null; email: string | null; district: string | null; pincode: string | null }

/** A merged company keeps its row and points at the one that replaced it. */
export async function followMerges(id: string): Promise<string> {
  let current = id;
  for (let hops = 0; hops < 20; hops++) {
    const row = await must(db().from("businesses").select("merged_into").eq("id", current).single());
    if (!row.merged_into) return current;
    current = row.merged_into;
  }
  throw new Error("merge chain is too long");
}

const plain = (text: string) => ` ${text.toLowerCase().replace(/\s+/g, " ").trim()} `;
/** One text is a part of the other one. Whole words only, or entry 1 would be found in entry 11. */
const overlaps = (a: string, b: string) => plain(a).includes(plain(b)) || plain(b).includes(plain(a));

/**
 * Reading the same list twice must not create the same company twice. `exact` is false when one reading has more of the
 * entry than the other: the AI can take another line with it, and an entry between two pieces is cut until both are read.
 */
export async function findSameEntry(b: ExtractedBusiness): Promise<{ id: string; exact: boolean } | null> {
  const [contracts, sources] = await Promise.all([
    must(db().from("contracts").select("business_id, evidence_text").eq("source_url", b.sourceUrl).eq("listed_name", b.name)),
    must(db().from("business_sources").select("business_id, evidence_text").eq("source_url", b.sourceUrl).eq("extracted->>name", b.name)),
  ]);
  const known = [...contracts, ...sources];
  const same = known.find((row) => row.evidence_text === b.evidenceText);
  if (same) return { id: await followMerges(same.business_id), exact: true };
  const parts = new Set<string>(known.filter((row) => overlaps(row.evidence_text, b.evidenceText)).map((row) => row.business_id));
  const ids = new Set(await Promise.all([...parts].map(followMerges)));
  // Two firms of this name in one list cannot be told apart by their text.
  const [id] = ids;
  return id && ids.size === 1 ? { id, exact: false } : null;
}

/** A company whose saving stopped in the middle: it has a row, but no source yet. Saving it again goes on with that row. */
export async function findHalfSaved(name: string): Promise<string | null> {
  const rows: { id: string; business_sources: unknown[] }[] = await must(db().from("businesses").select("id, business_sources(id)")
    .eq("name_normalized", name).eq("is_test", false).is("merged_into", null));
  return rows.find((row) => row.business_sources.length === 0)?.id ?? null;
}

/** The companies with the same GSTIN, phone or email. */
export async function findCandidates(name: string, known: Known): Promise<Candidate[]> {
  const all: (Omit<Candidate, "gstin" | "reason"> & { reason: Candidate["reason"] | "similar_name" })[] = await must(db().rpc("find_duplicates", {
    p_name: name, p_district: known.district, p_pincode: known.pincode,
    p_gstin: known.gstin, p_phone: known.phone, p_email: known.email,
  }));
  // The database function also gives companies that only have a similar name. It puts them last, and they do not count.
  const found = all.flatMap(({ reason, ...one }) => (reason === "similar_name" ? [] : [{ ...one, reason }]));
  if (found.length === 0) return [];
  const rows = await must(db().from("businesses").select("id, gstin").in("id", found.map((f) => f.business_id)));
  return found.map((f) => ({ ...f, gstin: rows.find((row) => row.id === f.business_id)?.gstin ?? null }));
}

/**
 * New details can show that two records are one company: the map gives the phone that another record already has.
 * Then they become one, and the older record stays. Returns the id to go on with.
 */
export async function joinSameCompany(id: string, details: Known): Promise<string> {
  const own = await must(db().from("businesses").select("name_normalized, gstin, phone, email").eq("id", id).single());
  const isNew = (["gstin", "phone", "email"] as const).some((field) => details[field] && !own[field]);
  if (!isNew) return id;
  const known = { gstin: own.gstin ?? details.gstin, phone: own.phone ?? details.phone, email: own.email ?? details.email, district: null, pincode: null };
  // These details came from a page or a map and not from an official list, so the name must fit as well.
  const others = (await findCandidates(own.name_normalized, known))
    .filter((one) => one.business_id !== id && one.score >= SIMILAR_NAME);
  const decision = decide(known, others);
  if (decision.action !== "merge") return id;
  const [keep, drop] = await must(db().from("businesses").select("id").in("id", [id, decision.into]).order("created_at"));
  if (!keep || !drop) return id;
  await maybe(db().rpc("merge_businesses", { p_keep: keep.id, p_drop: drop.id, p_actor: "system" }));
  return keep.id;
}
