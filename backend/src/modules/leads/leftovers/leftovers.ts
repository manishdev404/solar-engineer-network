import type { ExtractedBusiness } from "@testabc/shared";

type Columns = Record<string, string | null>;
const LABELS = { gstin: "GSTIN", phone: "phone", email: "email", website: "website", address: "address", pincode: "PIN code" } as const;
const FIELDS = Object.keys(LABELS) as (keyof typeof LABELS)[];

/** Values we read but could not put in their field: not valid, or a second phone number or email in the same cell. */
export function unusedValues(b: ExtractedBusiness, columns: Columns): string {
  return FIELDS.flatMap((field) => {
    const raw = b[field]?.replace(/\s+/g, " ").trim();
    if (!raw) return [];
    const kept = columns[field];
    const hasSecondPhone = field === "phone" && kept && raw.replace(/\D/g, "").replace(kept, "").length >= 6;
    const hasSecondEmail = field === "email" && raw.split("@").length > 2;
    return !kept || hasSecondPhone || hasSecondEmail ? [`Listed ${LABELS[field]}: ${raw}`] : [];
  }).join("\n");
}

/** When two sources disagree the first value stays in the field, so the other one is kept here. */
export function otherValues(existing: Record<string, unknown>, incoming: Columns): string {
  const same = (a: unknown, b: string) => String(a).toLowerCase().trim() === b.toLowerCase().trim();
  return [["name", "name"] as const, ...FIELDS.map((field) => [field, LABELS[field]] as const)].flatMap(([field, label]) => {
    const value = incoming[field];
    return value && existing[field] && !same(existing[field], value) ? [`Other ${label}: ${value.replace(/\s+/g, " ")}`] : [];
  }).join("\n");
}
