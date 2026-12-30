const LETTER = /[\p{L}\p{M}\p{N}]/u;

/** The letters and digits of a text, and where each of them stands in it. */
function lettersOf(text: string): { plain: string; places: number[] } {
  let plain = "";
  const places: number[] = [];
  let place = 0;
  for (const letter of text) {
    if (LETTER.test(letter)) {
      const small = letter.toLowerCase();
      plain += small;
      for (let i = 0; i < small.length; i++) places.push(place);
    }
    place += letter.length;
  }
  return { plain, places };
}

/** An entry with a long address and a contact person is about 300 letters long. */
const MAX_ENTRY = 500;

/** The page's own writing between two places of its letters. */
function sliceOf(page: string, places: number[], first: number, last: number): string {
  const [from = 0, to = 0] = [places[first], places[last]];
  return page.slice(from, to + String.fromCodePoint(page.codePointAt(to) ?? 0).length);
}

/**
 * Finds a passage in a page and gives it back in the page's own writing. Every letter and digit must be the same and in
 * the same order. Only spaces and signs may differ, because a model writes "M/s" for "M/s.", and ' for ’ and - for –.
 */
export function quote(page: string, passage: string): string | null {
  const wanted = lettersOf(passage).plain;
  if (!wanted) return null;
  const { plain, places } = lettersOf(page);
  const at = plain.indexOf(wanted);
  return at < 0 ? null : sliceOf(page, places, at, at + wanted.length - 1);
}

/**
 * Finds the entry of a firm on the page by itself, for when the model did not copy it exactly: the firm's name, and one of its
 * own contacts shortly after it, with no other firm in between. It gives the page's own writing, from the name to the last contact.
 */
export function entryOnPage(page: string, name: string, contacts: string[], otherNames: string[]): string | null {
  const { plain, places } = lettersOf(page);
  const wanted = lettersOf(name).plain;
  const own = contacts.map((contact) => lettersOf(contact).plain).filter((contact) => contact.length >= 7);
  const others = otherNames.map((other) => lettersOf(other).plain).filter((other) => other && !wanted.includes(other) && !other.includes(wanted));
  for (let at = wanted ? plain.indexOf(wanted) : -1; at >= 0; at = plain.indexOf(wanted, at + 1)) {
    const start = at + wanted.length;
    const next = others.map((other) => plain.indexOf(other, start)).filter((place) => place >= 0);
    const entry = plain.slice(0, Math.min(start + MAX_ENTRY, ...next));
    const ends = own.map((contact) => ({ from: entry.indexOf(contact, start), length: contact.length }))
      .filter(({ from }) => from >= 0).map(({ from, length }) => from + length);
    if (ends.length > 0) return sliceOf(page, places, at, Math.max(...ends) - 1);
  }
  return null;
}
