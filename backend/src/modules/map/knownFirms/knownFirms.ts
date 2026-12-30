import { type KnownFirm, type MapFirm, phonesIn } from "@testabc/shared";
import { db, must } from "../../../core/db/db";
import { normalizeEmail } from "../../leads/normalize/normalize";

/** A question to Supabase is a web address, so a long list is asked in parts. The addresses of the map are long. */
const URLS_AT_ONCE = 40;
const CONTACTS_AT_ONCE = 100;

const parts = <T>(list: T[], size: number): T[][] => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));
const unique = (list: string[]) => [...new Set(list)];

interface Company { id: string; name: string; phone: string | null; email: string | null }

async function companiesWith(column: "phone" | "email", values: string[]): Promise<Company[]> {
  const found = await Promise.all(parts(unique(values), CONTACTS_AT_ONCE).map((some) =>
    must(db().from("businesses").select("id, name, phone, email").in(column, some).eq("is_test", false).is("merged_into", null))));
  return found.flat() as Company[];
}

/** The companies that were saved from the same places of the map. */
async function savedFrom(urls: string[]): Promise<Map<string, { id: string; name: string }>> {
  const found = await Promise.all(parts(unique(urls), URLS_AT_ONCE).map((some) =>
    must(db().from("business_sources").select("source_url, businesses!inner(id, name)").in("source_url", some).is("businesses.merged_into", null))));
  const rows = found.flat() as unknown as { source_url: string; businesses: { id: string; name: string } }[];
  return new Map(rows.map((row) => [row.source_url, row.businesses]));
}

const phonesOf = ({ business }: MapFirm) => phonesIn(business.phone);
const emailsOf = ({ business }: MapFirm) => (business.email ?? "").split(",").flatMap((one) => normalizeEmail(one) ?? []);

/** Says for each company of the map if we have it already. It only compares the place, the phone and the email, without AI. */
export async function markKnown(firms: MapFirm[]): Promise<(MapFirm & { known: KnownFirm | null })[]> {
  const [places, byPhone, byEmail] = await Promise.all([
    savedFrom(firms.map((firm) => firm.business.sourceUrl)),
    companiesWith("phone", firms.flatMap(phonesOf)),
    companiesWith("email", firms.flatMap(emailsOf)),
  ]);
  return firms.map((firm) => {
    const place = places.get(firm.business.sourceUrl);
    if (place) return { ...firm, known: { ...place, by: "map" } };
    const phones = phonesOf(firm);
    const samePhone = byPhone.find((one) => one.phone !== null && phones.includes(one.phone));
    if (samePhone) return { ...firm, known: { id: samePhone.id, name: samePhone.name, by: "phone" } };
    const emails = emailsOf(firm);
    const sameEmail = byEmail.find((one) => one.email !== null && emails.includes(one.email));
    return { ...firm, known: sameEmail ? { id: sameEmail.id, name: sameEmail.name, by: "email" } : null };
  });
}
