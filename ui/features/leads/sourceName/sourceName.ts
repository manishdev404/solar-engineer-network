import { isMapUrl } from "@testabc/shared";
import type { LeadDetail } from "@/lib/types/types";

type Source = LeadDetail["sources"][number];
const hostOf = (url: string | null) => (url ? URL.parse(url)?.hostname.replace(/^www\./, "") ?? null : null);

/** What kind of source this is, in words that staff know. */
export function sourceName(source: Pick<Source, "source_url" | "data_sources">, website: string | null): string {
  if (source.data_sources) return source.data_sources.name;
  if (isMapUrl(source.source_url)) return "Open map";
  return hostOf(source.source_url) === hostOf(website) ? "Own website" : "Web page";
}

const plain = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, "");

/** The first source that says this value, so that every fact can be followed back. Null when code worked it out, for example from the PIN code. */
export function sourceOfValue(field: "phone" | "email" | "website" | "address" | "district" | "state" | "pincode" | "gstin", value: string, sources: Source[], website: string | null): string | null {
  const found = sources.find(({ extracted }) => plain(extracted[field] ?? "").includes(plain(value)));
  return found ? sourceName(found, website) : null;
}
