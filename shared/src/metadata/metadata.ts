const MAX_LENGTH = 20_000;

/** We must never keep Aadhaar, PAN or bank details, and lists sometimes have a column for them. */
const PRIVATE_LABEL = /\b(a+dh+a+r|uidai|pan(?!\s*india)|bank|ifsc|upi|a\/c|account\s*(no|num|number))\b/i;
const PRIVATE_VALUES = [
  /\b[A-Z]{5}\d{4}[A-Z]\b/i, // PAN. A GSTIN has one inside, but is one longer word, so it does not match.
  /\b[A-Z]{4}0[A-Z0-9]{6}\b/, // IFSC
  /(?<!\d)(?!91[6-9]\d{9}(?!\d))[2-9]\d{3}[\s-]?\d{4}[\s-]?\d{4}(?!\d)/, // Aadhaar, but not a mobile number with 91
];

const isPrivate = (line: string): boolean => {
  const label = line.includes(":") ? line.slice(0, line.indexOf(":")) : line;
  return PRIVATE_LABEL.test(label) || PRIVATE_VALUES.some((pattern) => pattern.test(line));
};

/**
 * Metadata is one long text with one fact on each line, for everything that has no field of its own.
 * This joins texts, and leaves out repeated lines and private numbers.
 */
export function joinMetadata(...parts: (string | null | undefined)[]): string {
  const seen = new Set<string>();
  const lines: string[] = [];
  let length = 0;
  for (const raw of parts.flatMap((part) => part?.split(/\r?\n/) ?? [])) {
    const line = raw.replace(/\s+/g, " ").trim();
    const key = line.toLowerCase();
    if (!line || seen.has(key) || isPrivate(line)) continue;
    if (length + line.length + 1 > MAX_LENGTH) break;
    seen.add(key);
    lines.push(line);
    length += line.length + 1;
  }
  return lines.join("\n");
}
