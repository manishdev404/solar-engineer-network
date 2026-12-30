import type { Contract } from "@testabc/shared";
import { squash } from "../../core/util/util";

const EMPTY: Contract = { number: null, work: null, authority: null, value: null, date: null };
const orNull = (contract: Contract) => (Object.values(contract).some((value) => value !== null) ? contract : null);

/** Every value must be in the text, like all other data. The work and the authority often stand above the whole list. */
export function verifyContract(contract: Contract | null, ownText: string, pageText: string): Contract | null {
  if (!contract) return null;
  const [own, page] = [squash(ownText), squash(pageText)];
  const proven = (value: string | null, text: string) => (value && squash(value) && text.includes(squash(value)) ? value.replace(/\s+/g, " ").trim() : null);
  const number = proven(contract.number, own);
  return orNull({
    // A serial number is not a contract number.
    number: number && squash(number).length > 3 && /\d/.test(number) ? number : null,
    work: proven(contract.work, page), authority: proven(contract.authority, page),
    value: proven(contract.value, own), date: proven(contract.date, own),
  });
}

/** Which heading of a table is which field. An end date must never be taken for the date it was given. */
const HEADINGS: [keyof Contract, RegExp][] = [
  ["date", /^(?!.*(valid|expir|end|complet|till|upto|up to)).*(\bdate\b|\bdated\b)/i],
  ["number", /(contract|work order|\bwo\b|\bloa\b|\bloi\b|agreement|tender|empanel\w*|order)\s*(no|number|ref|id)\b/i],
  ["value", /(contract|order|project|tender|work)\s*(value|amount|cost)|^(value|amount)\b/i],
  ["authority", /authority|issued by|awarded by|department|discom|\bclient\b/i],
  ["work", /name of (the )?work|scope|description of work|nature of work|project name|^work$/i],
];

/** For a clean table no AI is used, so the headings of the columns that no field took say what the contract is. */
export function contractFromLines(lines: string | null): Contract | null {
  const contract = { ...EMPTY };
  for (const line of lines?.split("\n") ?? []) {
    const [, label = "", value = ""] = /^([^:]{1,60}):\s+(.+)$/.exec(line) ?? [];
    const field = HEADINGS.find(([name, heading]) => contract[name] === null && heading.test(label))?.[0];
    if (field && value) contract[field] = value;
  }
  return orNull(contract);
}
