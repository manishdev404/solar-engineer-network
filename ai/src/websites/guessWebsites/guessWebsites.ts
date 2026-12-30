const LEGAL = new Set(["m", "s", "pvt", "ltd", "private", "limited", "llp", "opc", "p", "inc", "co", "company", "and", "the"]);
const COMMON_ENDS = new Set(["solutions", "solution", "systems", "system", "services", "service", "enterprises", "enterprise", "technologies",
  "technology", "industries", "projects", "works", "india"]);
const ENDINGS = ["com", "in"];
/** A shorter name belongs to somebody else nearly always. */
const MIN_LENGTH = 6;
const MAX_LENGTH = 40;

/**
 * Addresses that a company of this name would probably have, such as suryakiransolar.com. They cost nothing to try, but
 * they are guesses: the page must show the name and a fact that we know before anything on it is used.
 */
export function guessWebsites(name: string): string[] {
  // A name in another script gives no address.
  if (/[^\p{ASCII}]/u.test(name)) return [];
  const words = (name.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((word) => !LEGAL.has(word));
  const short = [...words];
  while (short.length > 1 && COMMON_ENDS.has(short.at(-1) ?? "")) short.pop();
  const names = [...new Set([words.join(""), short.join("")])].filter(({ length }) => length >= MIN_LENGTH && length <= MAX_LENGTH);
  return names.flatMap((one) => ENDINGS.map((ending) => `https://${one}.${ending}/`));
}
