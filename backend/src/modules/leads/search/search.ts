const TEXT_FIELDS = ["name", "email", "website", "gstin", "address", "district", "pincode"];

// Quotes, commas and brackets have a meaning in a PostgREST filter, so only plain characters stay.
export const plainText = (text: string) => text.replace(/[^\p{L}\p{M}\p{N}@._\s-]/gu, " ").replace(/\s+/g, " ").trim();
/** We keep 10 digits, so the country code or a zero before them would find nothing. */
export const digitsOf = (text: string) => text.replace(/^\s*\+\s*91/, "").replace(/\D/g, "").replace(/^(?:91|0)(?=\d{10}$)/, "");

/** One search box for name, phone, email, GSTIN and place, as a PostgREST "or" filter. Null when there is nothing to look for. */
export function searchClause(text: string): string | null {
  const clean = plainText(text);
  if (!clean) return null;
  const digits = digitsOf(clean);
  const isNumber = digits.length >= 4 && /^[\d\s.-]+$/.test(clean);
  return [
    ...TEXT_FIELDS.map((field) => `${field}.ilike."%${clean}%"`),
    ...(isNumber ? [`phone.ilike."%${digits}%"`] : []),
  ].join(",");
}
