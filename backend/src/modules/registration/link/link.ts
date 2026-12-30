import type { Language } from "@testabc/shared";
import { db, maybe, must } from "../../../core/db/db";
import { loadEnv } from "../../../core/env/env";

const linkOf = (token: string) => new URL(`/register/${token}`, loadEnv().UI_URL).href;

/** Each company has one private link, however often it is asked for. The page opens in the language of the last email. */
export async function registrationLink(businessId: string, language: Language): Promise<string> {
  await maybe(db().from("registrations").upsert({ business_id: businessId, language }, { onConflict: "business_id" }));
  const row = await must(db().from("registrations").select("token").eq("business_id", businessId).single());
  return linkOf(row.token);
}

/** Without making a link: when this company registered, and its link if it has one already. */
export async function registrationOf(businessId: string): Promise<{ registeredAt: string | null; link: string | null }> {
  const row = await maybe(db().from("registrations").select("token, registered_at").eq("business_id", businessId).maybeSingle());
  return { registeredAt: row?.registered_at ?? null, link: row ? linkOf(row.token) : null };
}

/** When this company registered, or null. */
export const registeredAt = async (businessId: string) => (await registrationOf(businessId)).registeredAt;
