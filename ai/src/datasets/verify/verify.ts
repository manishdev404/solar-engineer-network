import { type ExtractedBusiness, WEBSITE_LABELS } from "@testabc/shared";
import { squash } from "../../core/util/util";
import { verifyContract } from "../contractFields/contractFields";
import { verifyExtra } from "../extraDetails/extraDetails";
import { entryOnPage, quote } from "../quote/quote";

/** These identify one business, so they must be in its own entry. A neighbour's phone is also "on the page". */
const OWN = ["gstin", "phone", "email"] as const;
/** A page prints two numbers on two lines or with a slash, and the model joins them with a comma. So each is checked alone. */
function provenParts(field: (typeof OWN)[number], value: string, text: string): string | null {
  const plain = (part: string) => (field === "phone" ? part.replace(/\D/g, "") : squash(part));
  // Letters end a number, so digits of an address never join up with a phone.
  const own = field === "phone" ? text.replace(/[\s().+/,–-]/g, "") : text;
  const parts = value.split(field === "gstin" ? /[,;/\n]/ : /[,;/&\n]|\s+(?=\S+@)/).map((part) => part.trim());
  return parts.filter((part) => plain(part) !== "" && own.includes(plain(part))).join(", ") || null;
}
/** A PDF breaks an address like name@gm / ail.com over two lines, and the model may copy only the first. The page has the rest. */
export function wholeEmails(emails: string, page: string): string {
  return emails.split(", ").map((email) => {
    const plain = squash(email);
    if (/@.+\.[a-z]{2,}$/.test(plain)) return plain;
    const at = page.indexOf(plain);
    const rest = at < 0 || !plain.includes("@") ? null
      : /^[a-z0-9-]*\.(co\.in|org\.in|net\.in|com|in|net|org|co|biz|info)/.exec(page.slice(at + plain.length));
    return rest ? plain + rest[0] : email;
  }).join(", ");
}
const COPIED = ["website", "address", "district", "state", "registeredState", "pincode"] as const;

/** Some models write the two signs \n in place of a line break. The "n" would then count as a letter that is not on the page. */
const withLineBreaks = (record: ExtractedBusiness): ExtractedBusiness => Object.fromEntries(Object.entries(record)
  .map(([field, value]) => [field, typeof value === "string" ? value.replace(/\\r?\\?n/g, "\n") : value])) as ExtractedBusiness;

/**
 * The guard against invented data. The evidence must be on the page and contain the name,
 * and any other value that is not on the page becomes null.
 * On its own website the whole page is about the business. In a list only its own entry is.
 * `otherNames` are the other firms of the same answer: the entry of this one ends before them.
 */
export function verifyRecord(given: ExtractedBusiness, pageText: string, { ownWebsite = false, otherNames = [] as string[] } = {}): ExtractedBusiness | null {
  const record = withLineBreaks(given);
  const page = squash(pageText);
  /** The value as it is, or as the page writes it when only the signs differ. */
  const onPage = (value: string) => (squash(value) && page.includes(squash(value)) ? value : quote(pageText, value));
  // What we keep as proof is always the page's own text.
  const contacts = [record.phone, record.email].flatMap((value) => value?.split(/[,;/\n]/) ?? []);
  const evidenceText = onPage(record.evidenceText) ?? entryOnPage(pageText, record.name, contacts, otherNames);
  // info@suryasolar.in alone does not prove that the list names a firm "Surya Solar".
  if (!evidenceText || !quote(ownWebsite ? evidenceText : evidenceText.replace(/\S+@\S+/g, " "), record.name)) return null;
  const evidence = squash(evidenceText);
  const checked = { ...record, evidenceText };
  for (const field of COPIED) {
    const value = checked[field];
    // A PDF breaks an address into lines.
    checked[field] = (value && onPage(value)?.replace(/\s+/g, " ").trim()) || null;
  }
  for (const field of OWN) {
    const value = checked[field];
    if (value !== null) checked[field] = provenParts(field, value, ownWebsite ? page : evidence);
  }
  if (checked.email) checked.email = wholeEmails(checked.email, page);
  checked.services = checked.services?.filter((service) => page.includes(squash(service))) ?? null;
  checked.contract = ownWebsite ? null : verifyContract(checked.contract, evidenceText, pageText);
  checked.metadata = ownWebsite ? verifyExtra(checked, pageText, pageText, WEBSITE_LABELS) : verifyExtra(checked, evidenceText, pageText);
  return checked;
}
