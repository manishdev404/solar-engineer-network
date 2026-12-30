import { phonesIn } from "@testabc/shared";

/** Every function returns null for a value we cannot trust. Nothing is guessed. */

export function normalizeName(name: string): string {
  const clean = name
    .toLowerCase()
    .replace(/\bm\s*\/\s*s\b\.?/g, " ")
    // Before the dots go, or "Pvt.Ltd." becomes one unknown word.
    .replace(/\b(private|pvt|ltd|limited|llp)\b\.?/g, " ")
    // Dots join initials ("s.r. solar"), other punctuation separates words.
    .replace(/\./g, "")
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  return clean || name.toLowerCase().trim();
}

export function normalizePhone(value: string | null): string | null {
  const all = phonesIn(value);
  // A mobile is better than an office line, because people read messages there.
  return all.find((phone) => /^[6-9]/.test(phone)) ?? all[0] ?? null;
}

export function normalizeGstin(value: string | null): string | null {
  const clean = value?.toUpperCase().replace(/\s/g, "") ?? "";
  return /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(clean) ? clean : null;
}

export function normalizePincode(value: string | null): string | null {
  const clean = value?.replace(/\s/g, "") ?? "";
  return /^[1-9]\d{5}$/.test(clean) ? clean : null;
}

export function normalizeEmail(value: string | null): string | null {
  // A cell may hold two addresses. Take the first one that is valid.
  return value?.toLowerCase().split(/[\s,;]+/).find((part) => /^[^@]+@[^@]+\.[^@]+$/.test(part)) ?? null;
}

export function normalizeWebsite(value: string | null): string | null {
  const clean = value?.trim() ?? "";
  if (!clean || /\s/.test(clean)) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(clean) ? clean : `https://${clean}`);
    return url.hostname.includes(".") && !url.username ? url.href : null;
  } catch {
    return null;
  }
}

/** "WARANGAL" and "warangal " must count as the same place. */
export function normalizePlace(value: string | null): string | null {
  const clean = value?.replace(/\s+/g, " ").trim().toLowerCase();
  if (!clean) return null;
  return clean.replace(/(^|[\s-])\p{L}/gu, (letter) => letter.toUpperCase());
}
