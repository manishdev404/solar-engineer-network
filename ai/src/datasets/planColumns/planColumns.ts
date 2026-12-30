import { COLLECT_ALL, phonesIn, realState, RECIPE_FIELDS, type RecipeField, type SourceRecipe, STATES } from "@testabc/shared";
import { isBlank } from "../extraDetails/extraDetails";
import type { SourcePage } from "../readSource/readSource";

/** Titles can stand above the headings. */
const HEADING_WITHIN = 10;
/** A few cells may be odd. More than that means the heading says something else than we think. */
const MIN_FITTING = 0.8;

const KEYS: [RecipeField, string[]][] = [
  ["phone", ["phone", "phones", "mobile", "telephone", "tel", "cell", "whatsapp"]],
  ["email", ["email", "emails"]], ["website", ["website", "url"]], ["gstin", ["gst", "gstin"]],
  ["pincode", ["pincode", "pin", "zip"]], ["state", ["state"]], ["district", ["district", "dist"]], ["address", ["address"]],
];
const FIRM = ["company", "firm", "agency", "vendor", "vendors", "supplier", "contractor", "bidder", "installer", "organisation", "organization",
  "developer", "integrator", "enterprise", "entity", "business", "epc"];
const NAME_WORDS = new Set([...FIRM, "name", "names", "of", "the", "and", "or", "a", "in", "m", "s", "full", "solar", "rooftop", "registered", "empanelled",
  "approved", "selected", "successful", "authorised", "authorized"]);
/** Words that may stand beside a key word and do not change what the column is. */
const OTHER_WORDS = new Set([...NAME_WORDS, "no", "nos", "number", "numbers", "id", "ids", "code", "office", "official", "registration", "complete",
  "with", "contact", "person", "correspondence", "communication", "postal", "ut"]);
const PARTS_OF_ADDRESS: RecipeField[] = ["district", "state", "pincode"];

const wordsOf = (heading: string): string[] => heading.toLowerCase()
  .replace(/\be[\s-]?mail\b/g, "email").replace(/\bweb\s?site\b/g, "website").replace(/\bpin\s?code\b/g, "pincode").match(/\p{L}+/gu) ?? [];

/** Which field a column holds. "mixed" when one cell holds several, so only the AI can take them apart. Null for every other column. */
export function fieldOf(heading: string): RecipeField | "mixed" | null {
  const words = wordsOf(heading);
  const has = (word: string) => words.includes(word);
  const hits = KEYS.filter(([, keys]) => keys.some(has)).map(([field]) => field);
  const firm = FIRM.some(has);
  if ((hits.length > 0 || firm || has("contact")) && ["detail", "details", "particulars", "info", "information"].some(has)) return "mixed";
  const [first] = hits;
  if (first) {
    const field = hits.includes("address") && hits.every((hit) => hit === "address" || PARTS_OF_ADDRESS.includes(hit)) ? "address" : first;
    if (field !== "address" && hits.length > 1) return "mixed";
    if (has("name") && field !== "district" && field !== "state") return "mixed";
    if (!words.every((word) => OTHER_WORDS.has(word) || KEYS.some(([, keys]) => keys.includes(word)))) return null;
    return field === "state" && has("registered") ? "registeredState" : field;
  }
  if (has("contact")) return words.every((word) => ["contact", "no", "nos", "number", "numbers"].includes(word)) ? "phone" : null;
  return (firm || (words.length === 1 && has("name"))) && words.every((word) => NAME_WORDS.has(word)) ? "name" : null;
}

const hasLetters = (cell: string) => /\p{L}/u.test(cell);
const FITS: Record<RecipeField, (cell: string) => boolean> = {
  // A name with a PIN code, a phone or an email in it is a whole entry in one cell.
  name: (cell) => hasLetters(cell) && !/\d{6}|@/.test(cell),
  gstin: (cell) => /\d{2}[A-Z]{5}\d{4}[A-Z][0-9A-Z]{3}/i.test(cell.replace(/\s/g, "")),
  phone: (cell) => phonesIn(cell).length > 0 || cell.replace(/\D/g, "").length >= 6,
  email: (cell) => cell.includes("@"), website: (cell) => /\.\p{L}{2,}/u.test(cell), address: hasLetters,
  district: (cell) => hasLetters(cell) && !/\d/.test(cell),
  state: (cell) => realState(cell) !== null, registeredState: (cell) => realState(cell) !== null,
  pincode: (cell) => /^\d{3}\s?\d{3}$/.test(cell.trim()),
};

const signature = (fields: ReturnType<typeof fieldOf>[]) => fields.map((field) => field ?? "-").join();
const countOf = (fields: ReturnType<typeof fieldOf>[]) => fields.filter((field) => field !== null).length;

/**
 * Finds out from its headings how to read an Excel or CSV table, so that code reads it, exact and free.
 * Null when anything is unclear: no headings, two things in one cell, sheets with other columns, or an admin who wants
 * only some of the entries. Then the AI looks at it, as before.
 */
export function planColumns(page: SourcePage, wish: string | null): SourceRecipe | null {
  if (page.kind !== "csv" || (wish !== null && wish.trim() !== COLLECT_ALL)) return null;
  const { rows } = page;
  const at = rows.slice(0, HEADING_WITHIN).findIndex((row) => countOf(row.map(fieldOf)) >= 2);
  if (at < 0) return null;
  const fields = (rows[at] ?? []).map(fieldOf);
  if (fields.includes("mixed") || fields.filter((field) => field === "name").length !== 1) return null;
  const data = rows.slice(at + 1);
  // Repeated headings are fine. Other headings mean a second table, or headings in two rows.
  if (data.length === 0 || data.some((row) => { const own = row.map(fieldOf); return countOf(own) >= 2 && signature(own) !== signature(fields); })) return null;

  // Of two phone columns the first one is the field, and the other one stays with its heading in the extra details.
  const columns = Object.fromEntries(RECIPE_FIELDS.map((field) => [field, fields.includes(field) ? fields.indexOf(field) : null])) as Record<RecipeField, number | null>;
  const body = data.filter((row) => countOf(row.map(fieldOf)) < 2 && !isNumbering(row));
  for (const field of RECIPE_FIELDS) {
    const column = columns[field];
    if (column === null) continue;
    const cells = body.map((row) => row[column] ?? "").filter((cell) => !isBlank(cell));
    if (cells.filter(FITS[field]).length < cells.length * MIN_FITTING) return null;
  }
  const title = rows.slice(0, at).flat().join(" ").toLowerCase();
  const named = STATES.filter((state) => title.includes(state.toLowerCase()));
  return {
    kind: "csv", mode: "table", rowSelector: null, columns, headerRows: at + 1, pagination: null, files: [],
    state: named.length === 1 ? named[0] ?? null : null, requiredFields: ["name"], notes: "Code reads the columns by their headings, without AI",
  };
}

/** Some lists number their columns in a row of its own: 1, 2, 3, 4. */
export function isNumbering(cells: string[]): boolean {
  const filled = cells.filter((cell) => cell.trim());
  return filled.length >= 2 && filled.every((cell) => /^\(?\d{1,2}\)?$/.test(cell.trim()));
}
