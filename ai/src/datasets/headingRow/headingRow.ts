import { RECIPE_FIELDS } from "@testabc/shared";

/** The words that lists use above their columns. */
const HEADING_WORDS = new Set(`name names of the and or with in company firm agency vendor supplier bidder contractor installer
  solar empanelled registered office full complete details address location district city town place state pin pincode code zip
  phone mobile contact cell tel telephone no nos number numbers person e mail email id ids website web site url gst gstin`.split(/\s+/));

const isHeading = (value: string) => (value.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).every((word) => HEADING_WORDS.has(word));

/**
 * True for a row that only repeats the headings, such as "Name of the company | District | Address".
 * Every word of every value must be a heading word, and there must be two values, so a firm called "The Solar Company" is never lost.
 */
export function isHeadingRow(values: Partial<Record<(typeof RECIPE_FIELDS)[number], string | null>>): boolean {
  const filled = RECIPE_FIELDS.flatMap((field) => values[field]?.trim() || []);
  return filled.length >= 2 && filled.every(isHeading);
}
