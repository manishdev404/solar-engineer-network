/** Words that a list writes and a map leaves out, or the other way round. */
const LEGAL = /\b(pvt|private|ltd|limited|llp|opc)\b\.?/g;
const SMALL = new Set(["india", "and", "the"]);

/** "M/s. Four Solar Energy Systems Pvt. Ltd" and "Four Solar Energy System" have the same words. */
export function companyWords(name: string): string[] {
  const plain = name.toLowerCase()
    .replace(/\bm\s*\/\s*s\b\.?/g, " ").replace(/\(?\bp\b\.?\)?\s*(?=(ltd|limited)\b)/g, " ").replace(LEGAL, " ")
    // Dots join initials ("s.r. solar"), other signs separate words.
    .replace(/[.'’]/g, "")
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();
  return plain.split(" ").filter((word) => word && !SMALL.has(word))
    .map((word) => (word.length > 3 ? word.replace(/ies$/, "y").replace(/([^s])s$/, "$1") : word));
}

export const companyKey = (name: string) => companyWords(name).join("");

/** The whole name must fit. "start": one name goes on after the other ends, so it needs more proof. */
export function compareNames(a: string, b: string): "same" | "start" | "other" {
  const [x, y] = [companyWords(a), companyWords(b)];
  if (x.length === 0 || y.length === 0) return "other";
  if (x.join("") === y.join("")) return "same";
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  return short.length >= 2 && short.every((word, i) => long[i] === word) ? "start" : "other";
}
