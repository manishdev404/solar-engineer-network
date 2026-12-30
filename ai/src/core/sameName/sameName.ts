const words = (text: string) => new Set(text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu)?.filter((word) =>
  word.length > 2 && !["pvt", "ltd", "private", "limited", "llp", "solar", "energy", "power", "systems", "solutions"].includes(word)));

/** True when the site's own address carries the name, so it is their website and not a directory that lists them. */
export function isNamedAfter(url: string, name: string): boolean {
  const host = new URL(url).hostname.replace(/[^a-z0-9]/gi, "").toLowerCase();
  return [...words(name)].some((word) => word.length > 3 && host.includes(word));
}

/** Common words like "solar" are ignored, or every firm in town would match. */
export function sameName(a: string, b: string): boolean {
  const [x, y] = [words(a), words(b)];
  return x.size > 0 && [...x].every((word) => y.has(word));
}
