import { z } from "zod";
import { BRAND } from "../../brand/brand";
import { type Language, languageSchema } from "../../common/common";

export const RESPONSES = ["interested", "undecided", "question", "not_interested", "unclear"] as const;
export type LeadResponse = (typeof RESPONSES)[number];
export const RESPONSE_LABELS: Record<LeadResponse, string> = {
  interested: "Interested", undecided: "Undecided", question: "Has a question", not_interested: "Not interested", unclear: "Unclear",
};
export const RESPONSE_LEVELS = ["high", "medium", "low"] as const;

/** What the AI reads in a reply. The quote must be in the reply, or code sets it to "unclear". */
export const replyReadingSchema = z.object({
  response: z.enum(RESPONSES), level: z.enum(RESPONSE_LEVELS).nullable(), quote: z.string().nullable(),
  /** They want no more messages, in any words and any language. */
  wantsNoMore: z.boolean(),
});
export type ReplyReading = z.infer<typeof replyReadingSchema>;
/** With the language of the reply, such as "te-IN", and what it says in English. Both are null when that is not known. */
export const readReplySchema = replyReadingSchema.extend({ wantsNoMore: z.boolean().default(false), language: z.string().nullable().default(null), english: z.string().nullable().default(null) });
export type ReadReply = z.infer<typeof readReplySchema>;

export const emailTextSchema = z.object({ subject: z.string().trim().min(3).max(320), body: z.string().trim().min(20).max(3000) });
export type EmailText = z.infer<typeof emailTextSchema>;
/** `english` is the text before it was translated, or null for an English email. */
export const draftedEmailSchema = emailTextSchema.extend({ english: z.string().nullable() });
export type DraftedEmail = z.infer<typeof draftedEmailSchema>;

/** What a person chooses before the AI writes. */
export const emailOptionsSchema = z.object({
  language: languageSchema.default("en"),
  note: z.string().trim().max(1000).nullable().default(null).transform((note) => note || null),
});
export type EmailOptions = z.infer<typeof emailOptionsSchema>;

/**
 * "invite" asks for a reply. "register" answers a yes, and "follow_up" goes on after the first email of a campaign:
 * for both, code adds the private registration link below the message.
 */
export const EMAIL_PURPOSES = ["invite", "register", "follow_up"] as const;
export type EmailPurpose = (typeof EMAIL_PURPOSES)[number];

/** What a person wants to be different in one of the first emails. */
export const emailSuggestionSchema = z.object({ suggestion: z.string().trim().min(3).max(1000) });

/** What the AI may know when it writes. Never the score, a phone number or a private detail. */
export const emailContextSchema = z.object({
  purpose: z.enum(EMAIL_PURPOSES),
  name: z.string(), kind: z.string(), district: z.string().nullable(), state: z.string().nullable(),
  services: z.array(z.string()), details: z.string(),
  contracts: z.array(z.object({ work: z.string().nullable(), authority: z.string().nullable(), given: z.string().nullable() })),
  language: languageSchema, note: z.string().nullable(),
  /** What their last reply means, for a follow-up. Null: they have not replied. */
  reply: z.enum(RESPONSES).nullable().default(null),
  /** Which of the two first emails this is, so that they differ. */
  variant: z.union([z.literal(1), z.literal(2)]).optional(),
  /** Our own draft, when a person wants it changed. The note then says how. */
  oldDraft: z.string().optional(),
  /** Earlier emails, oldest first, when this one is a follow-up or an answer. */
  thread: z.array(z.object({ from: z.enum(["us", "them"]), body: z.string() })),
});
export type EmailContext = z.infer<typeof emailContextSchema>;

/** A translation is often longer, and the database takes 150. */
const MAX_SUBJECT = 100;
/** The model is asked for a little less. The link and its explanation still have to fit below a registration message. */
const MAX_WORDS: Record<EmailPurpose, number> = { invite: 180, register: 110, follow_up: 120 };
/** Checks on what the AI wrote. A person can still change the draft before sending it. */
export function emailProblems({ subject, body }: EmailText, purpose: EmailPurpose = "invite"): string[] {
  const text = `${subject}\n${body}`;
  const problems: string[] = [];
  if (subject.includes("\n") || subject.length > MAX_SUBJECT) problems.push(`the subject must be one short line, under ${MAX_SUBJECT} characters, without the email itself`);
  if (/https?:|www\./i.test(text)) problems.push("it must not have a link");
  if (/₹|\brs\.?\s*\d|\binr\b|\brupees\b/i.test(text)) problems.push("it must not name an amount of money");
  if (/\{\{|\[[^\]]*\]/.test(text)) problems.push("it must not have a gap to fill in, such as [name]");
  if (purpose === "invite" && !/\breply\b/i.test(body)) problems.push("it must ask them to reply if they are interested");
  if (/\btrust score\b|\bverdict\b/i.test(text)) problems.push("it must not mention our score");
  if (body.split(/\s+/).length > MAX_WORDS[purpose]) problems.push(`it must be under ${MAX_WORDS[purpose] - 30} words`);
  return problems;
}

/** Added by code, so that it is on every email. A reply with STOP opts the business out. */
export const EMAIL_FOOTER = `${BRAND.notice} To get no more emails from us, reply with STOP.`;
/** Fixed texts and not translated ones, because the word STOP must stay as it is. */
export const EMAIL_FOOTERS: Record<Language, string> = {
  en: EMAIL_FOOTER,
  te: "ఇది ఒక పరీక్ష. Test ABC నిజమైన కంపెనీ కాదు. మా నుండి ఇకపై ఇమెయిల్‌లు వద్దనుకుంటే, STOP అని రిప్లై ఇవ్వండి.",
  mr: "ही एक चाचणी आहे. Test ABC ही खरी कंपनी नाही. आमच्याकडून आणखी ईमेल नको असल्यास, STOP असे उत्तर द्या.",
  hi: "यह एक परीक्षण है। Test ABC कोई असली कंपनी नहीं है। हमसे और ईमेल नहीं चाहिए, तो STOP लिखकर जवाब दें।",
};
/** What a request in another language becomes in English. */
const NO_MORE = /^\W*(please\s+)?(do not|don['’]?t)\s+(contact|email|mail|message)\s+(me|us)\b|^\W*(please\s+)?(do not|don['’]?t)\s+send\s+(me\s+|us\s+)?(any\s+)?(more\s+)?(e-?mails?|messages?)\b/i;
const NATIVE_STOP = /^[\s"'“]*(स्टॉप|స్టాప్)[\s"'”.!।]*(\n|$)/;
const STOP = /^\W*(please\s+)?(stop(\s+(emailing|mailing|sending|writing|contacting|these|all)\b.*)?|unsubscribe(\s.*)?)\W*(\n|$)/i;
export const isStop = (reply: string) => [STOP, NATIVE_STOP, NO_MORE].some((pattern) => pattern.test(reply.trim()));

export const pastedReplySchema = z.object({ text: z.string().trim().min(1).max(20_000) });

/** The filter on the leads page. "waiting" means: emailed, and no answer yet. */
export const RESPONSE_FILTERS = ["waiting", ...RESPONSES] as const;
export type ResponseFilter = (typeof RESPONSE_FILTERS)[number];
