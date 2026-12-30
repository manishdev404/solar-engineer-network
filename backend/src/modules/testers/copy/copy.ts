import { db, maybe, must } from "../../../core/db/db";
import { AppError } from "../../../core/errors/errors";
import { normalizeName } from "../../leads/normalize/normalize";

export interface TestCopy { id: string; name: string; emailed_at: string | null }

/** The copy of a real company, if it has one already. */
export const copyOf = async (realId: string): Promise<TestCopy | null> =>
  maybe(db().from("businesses").select("id, name, emailed_at").eq("copy_of", realId).maybeSingle());

/**
 * A test entry that stands in for a real company, with our own inbox as its address. The real phone, email, website and
 * address are not copied, so the copy holds no way to reach the company. Its name says what it is, also on the leaderboard.
 */
export async function makeTestCopy(realId: string, inbox: string): Promise<TestCopy> {
  const real = await maybe(db().from("businesses").select("name, kind, district, state, pincode, services, language, opted_out_at, is_test").eq("id", realId).maybeSingle());
  if (!real || real.is_test) throw new AppError(404, "NOT_FOUND", "Business not found.");
  if (real.opted_out_at) throw new AppError(409, "OPTED_OUT", "This business has opted out and cannot be emailed.");
  const name = `${real.name} (test copy)`;
  await maybe(db().from("businesses").upsert({
    name, name_normalized: normalizeName(name), kind: real.kind, district: real.district, state: real.state, pincode: real.pincode,
    services: real.services, language: real.language, email: inbox, is_test: true, copy_of: realId,
  }, { onConflict: "copy_of", ignoreDuplicates: true }));
  return must(db().from("businesses").select("id, name, emailed_at").eq("copy_of", realId).single());
}
