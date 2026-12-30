import { type DraftedEmail, type Language, LANGUAGES, regionalOf } from "@testabc/shared";
import { audit, db, maybe, must } from "../../../core/db/db";
import { AppError } from "../../../core/errors/errors";
import { askForEmail, type LeadEmail, leadToEmail, replaceDraft } from "../service/emails.service";

const NUMBERS = [1, 2] as const;
type Number12 = (typeof NUMBERS)[number];
export interface EmailOption { id: string; language: Language; number: Number12; subject: string; body: string; english: string | null; note: string | null }
type Lead = Awaited<ReturnType<typeof leadToEmail>>;
const COLUMNS = "id, language, number, subject, body, english, note";

/** The language the company has chosen, or else the one of its state. */
const nativeOf = (lead: { language: string | null; state: string | null }): Language =>
  LANGUAGES.find((one) => one !== "en" && one === lead.language) ?? regionalOf([lead.state]);

const stored = async (id: string): Promise<EmailOption[]> =>
  await must(db().from("lead_email_options").select(COLUMNS).eq("business_id", id).order("number")) as EmailOption[];

export async function listOptions(id: string): Promise<{ languages: Language[]; options: EmailOption[] }> {
  const lead = await maybe(db().from("businesses").select("language, state").eq("id", id).maybeSingle());
  if (!lead) throw new AppError(404, "NOT_FOUND", "Business not found.");
  return { languages: ["en", nativeOf(lead)], options: await stored(id) };
}

/** These are first emails only. What follows depends on what the company answers. */
async function leadBeforeFirst(id: string): Promise<Lead> {
  const lead = await leadToEmail(id);
  if (lead.closed_as) throw new AppError(409, "WRONG_STAGE", "This company is our partner already. Open it again as a lead first.");
  if (lead.emailed_at) throw new AppError(409, "WRONG_STAGE", "The first email was sent already. Go on with a follow-up.");
  return lead;
}

const save = (id: string, language: Language, number: Number12, { subject, body, english }: DraftedEmail, note: string | null = null) =>
  maybe(db().from("lead_email_options").upsert({ business_id: id, language, number, subject, body, english, note }, { onConflict: "business_id,language,number" }));

/** The AI gives the English text as one piece, with the subject in the first line. */
function englishOf({ english }: DraftedEmail): DraftedEmail | null {
  const [subject = "", ...rest] = (english ?? "").split("\n\n");
  return rest.length > 0 ? { subject, body: rest.join("\n\n"), english: null } : null;
}

/** One pair says the same in both languages. Without the translation there is still the English one. */
async function writePair(lead: Lead, variant: Number12, native: Language): Promise<void> {
  const inNative = await askForEmail(lead, "invite", { language: native, note: null }, { variant }).catch((error: unknown) => {
    console.error(`email option ${variant} in ${native}:`, error instanceof Error ? error.message : error);
    return null;
  });
  const english = (inNative && englishOf(inNative)) ?? await askForEmail(lead, "invite", { language: "en", note: null }, { variant });
  await save(lead.id, "en", variant, english);
  if (inNative) await save(lead.id, native, variant, inNative);
}

/** Writes the four first emails: two in English and two in the language of the company. Nothing is chosen by this. */
export async function writeOptions(id: string, actor: string): Promise<void> {
  const lead = await leadBeforeFirst(id);
  // First, so that no AI is paid when there is no place to keep the texts.
  await stored(id);
  const native = nativeOf(lead);
  const results = await Promise.allSettled(NUMBERS.map((number) => writePair(lead, number, native)));
  const failed = results.filter((one) => one.status === "rejected");
  if (failed.length === NUMBERS.length) throw failed[0]!.reason;
  await audit(actor, "write_email_options", "business", id, { native, failed: failed.length });
}

/** Writes one of the four again, as a person asks. The other three stay. */
export async function rewriteOption(id: string, optionId: string, suggestion: string, actor: string): Promise<void> {
  const lead = await leadBeforeFirst(id);
  const { language, number, subject, body, english } = await findOption(id, optionId);
  const text = await askForEmail(lead, "invite", { language, note: suggestion }, { variant: number, oldDraft: english ?? `${subject}\n\n${body}` });
  await save(id, language, number, text, suggestion);
  await audit(actor, "rewrite_email_option", "business", id, { language, number, suggestion });
}

async function findOption(id: string, optionId: string): Promise<EmailOption> {
  const option = (await stored(id)).find((one) => one.id === optionId);
  if (!option) throw new AppError(404, "NOT_FOUND", "This email was not found. Reload the page.");
  return option;
}

/** The chosen one becomes the draft. A person still reads and approves it before it is sent. */
export async function chooseOption(id: string, optionId: string, actor: string): Promise<LeadEmail> {
  await leadBeforeFirst(id);
  const { language, number, note, ...text } = await findOption(id, optionId);
  const draft = await replaceDraft(id, { subject: text.subject, body: text.body, english: text.english }, language, note);
  await audit(actor, "choose_email_option", "business", id, { language, number });
  return draft;
}
