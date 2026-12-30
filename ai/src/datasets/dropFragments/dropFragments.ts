import type { ExtractedBusiness } from "@testabc/shared";
import { squash } from "../../core/util/util";

const contactsOf = (record: ExtractedBusiness): string[] => [
  ...(record.phone?.split(/[,;/&\n]/) ?? []).map((phone) => phone.replace(/\D/g, "").slice(-8)).filter((digits) => digits.length === 8),
  ...(record.email ? [squash(record.email)] : []),
];

/** What the comparison needs, prepared once: every entry is compared with all the others. */
interface Entry { record: ExtractedBusiness; name: string; plainName: string; evidence: string; contacts: string[]; noContact: boolean }
const entryOf = (record: ExtractedBusiness): Entry => ({
  record, name: squash(record.name), evidence: squash(record.evidenceText), contacts: contactsOf(record),
  noContact: !record.phone && !record.email && !record.gstin,
  plainName: record.name.toLowerCase().replace(/^\s*m\/s\b/, "").replace(/[^\p{L}\p{M}\p{N}]/gu, ""),
});

/** Only a name, and another entry has that name and more: the text was cut in the middle of the name. */
const isCutName = (entry: Entry, whole: Entry) => entry.noContact && !entry.record.address && whole.name.startsWith(entry.name);

/** Only the first lines of an entry that was also read whole. One reading has "M/s." or a sign more in the name. */
const isStartOf = (entry: Entry, whole: Entry) => entry.noContact && entry.plainName === whole.plainName
  && whole.evidence.length > entry.evidence.length && whole.evidence.includes(entry.evidence);

/** The "name" is inside the text of another entry with the same contact. */
const isPartOf = (entry: Entry, whole: Entry) => whole.contacts.some((contact) => entry.contacts.includes(contact))
  && whole.evidence.includes(entry.name)
  && (whole.record.evidenceText.length > entry.record.evidenceText.length || !entry.evidence.includes(whole.name));

/**
 * When a text is cut in the middle of an entry, the second half starts with a piece of the address, and the model
 * takes that for a name. Such a record is dropped if the whole entry was read too: it has the same contact, and
 * the "name" is somewhere inside its text. The contact person of a firm is no firm either.
 */
export function dropFragments(records: ExtractedBusiness[]): ExtractedBusiness[] {
  const entries = records.map(entryOf);
  return entries.filter((entry) => !entries.some((whole) => whole !== entry && whole.name !== entry.name
    && whole.record.sourceUrl === entry.record.sourceUrl && (isCutName(entry, whole) || isStartOf(entry, whole) || isPartOf(entry, whole))))
    .map(({ record }) => record);
}
