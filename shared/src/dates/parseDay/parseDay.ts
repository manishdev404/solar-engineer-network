const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/**
 * A date as an Indian list writes it (12/03/2025, 12-Mar-25, 2025-03-12), as "2025-03-12".
 * Null when it is not one exact day, for example "2024-25". Nothing is guessed.
 */
export function parseDay(text: string | null): string | null {
  const clean = text?.trim().toLowerCase() ?? "";
  const iso = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(clean);
  const numbers = /^(\d{1,2})\s?[-/.]\s?(\d{1,2})\s?[-/.]\s?(\d{4}|\d{2})$/.exec(clean);
  const words = /^(\d{1,2})(?:st|nd|rd|th)?[\s\-/.]*([a-z]{3,9})[\s\-/.,]*(\d{4}|\d{2})$/.exec(clean);
  const [day, month, year] = iso ? [iso[3], iso[2], iso[1]]
    : numbers ? [numbers[1], numbers[2], numbers[3]]
      : words ? [words[1], String(MONTHS.indexOf(words[2]?.slice(0, 3) ?? "") + 1), words[3]] : [];
  if (!day || !month || !year) return null;
  const date = `${year.length === 2 ? `20${year}` : year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
  const parsed = new Date(`${date}T00:00:00Z`);
  // JavaScript turns 31 February into 3 March, so the day must come back the same.
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(date) ? date : null;
}
