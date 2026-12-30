/** Every Indian number in a cell, as 10 digits, in the order written. A list often puts two or three in one cell. */
export function phonesIn(value: string | null): string[] {
  const found: string[] = [];
  for (const part of (value ?? "").split(/[,/;|\n]|\bor\b/i)) {
    const digits = part.replace(/\D/g, "").replace(/^(?:0091|91)(?=\d{10}$)/, "").replace(/^0(?=\d{10}$)/, "");
    if (/^[1-9]\d{9}$/.test(digits)) found.push(digits);
    // Two numbers with only a space between them, as in a PDF.
    else found.push(...(part.match(/(?<!\d)[6-9]\d{9}(?!\d)/g) ?? []));
  }
  return [...new Set(found)];
}
