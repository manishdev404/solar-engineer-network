const MONTH = "(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*";
/** Hindi, Marathi and Telugu letters: months can be written in these too. */
const INDIAN_WORD = "[\\u0900-\\u097F\\u0C00-\\u0C7F]+";

/**
 * False when no date since `oldest` can be on the page. Then the AI has nothing to find, so it is not asked.
 * It only looks for a year, so a true answer proves nothing yet. The year of a copyright line does not count.
 */
export function mayHaveDateSince(text: string, oldest: Date, today: Date): boolean {
  const plain = text.replace(/(©|\(c\)|copyright)\s*(©|\(c\))?\s*(\d{4}\s*[-–]\s*)?\d{4}/gi, " ");
  for (let year = oldest.getFullYear(); year <= today.getFullYear(); year++) {
    const short = String(year).slice(2);
    if (new RegExp(`(?<!\\d)${year}(?!\\d)|[/.\\-'’]${short}(?!\\d)|(?:${MONTH}|${INDIAN_WORD})[.,]?\\s+${short}(?!\\d)`, "i").test(plain)) return true;
  }
  return false;
}
