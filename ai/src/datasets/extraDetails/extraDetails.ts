import { type ExtractedBusiness, joinMetadata } from "@testabc/shared";
import { squash } from "../../core/util/util";
import { tidy } from "../../tools/readHtml/readHtml";

/** Lists often write a dash for an empty cell. */
export const isBlank = (value: string) => /^[-–.\s]*$|^(na|n\/a|nil)$/i.test(value);
const SERIAL = /^(#|(s|sr|sl)\.?\s*(no|number)?\.?|serial\s*(no|number)?\.?)$/i;

/** Every cell of a table row that no field took, as "Heading: value" lines. No AI is used. */
export function extraFromRow(cells: string[], header: string[], usedColumns: Set<number>, taken: (string | null)[]): string | null {
  const known = new Set(taken.flatMap((value) => (value ? [squash(value)] : [])));
  // A merged cell shifts the columns, and a wrong label is worse than none.
  const hasLabels = header.length === cells.length;
  return joinMetadata(...cells.map((cell, index) => {
    const value = tidy(cell);
    const label = hasLabels ? tidy(header[index] ?? "").replace(/:$/, "") : "";
    if (usedColumns.has(index) || isBlank(value) || known.has(squash(value)) || SERIAL.test(label)) return null;
    return label ? `${label}: ${value}` : value;
  })) || null;
}

/** Whole words only, so that "5" is not found inside a phone number. */
function contains(text: string, part: string): boolean {
  const escaped = part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return part !== "" && new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, "u").test(text);
}

/**
 * Keeps only the lines whose value is in the business's own text. A label that is not on the page
 * is the model's own word, so then only the value stays. `ourLabels` are the ones that we asked for, so they always stay.
 */
export function verifyExtra(record: ExtractedBusiness, ownText: string, pageText: string, ourLabels: readonly string[] = []): string | null {
  const own = tidy(ownText).toLowerCase();
  const page = tidy(pageText).toLowerCase();
  const { name, gstin, phone, email, website, address, district, state, pincode } = record;
  const known = new Set([name, gstin, phone, email, website, address, district, state, pincode]
    .flatMap((value) => (value ? [squash(value)] : [])));
  return joinMetadata(...(record.metadata ?? "").split("\n").map((raw) => {
    const line = tidy(raw);
    const [, label = "", value = line] = /^([^:]{1,60}):\s+(.+)$/.exec(line) ?? [];
    if (isBlank(value) || known.has(squash(value)) || !contains(own, value.toLowerCase())) return null;
    // The label may show that this is a private number, so it must reach that check even when it is not on the page.
    if (!joinMetadata(line)) return null;
    return label && (ourLabels.includes(label) || contains(page, label.toLowerCase())) ? `${label}: ${value}` : value;
  })) || null;
}
