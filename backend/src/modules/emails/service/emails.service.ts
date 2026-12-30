import { type DraftedEmail, draftedEmailSchema, EMAIL_FOOTERS, type EmailContext, type EmailOptions, type EmailPurpose, type EmailText, FAILURE_STAGES, followUpText, isOutdated, isStop, type Language, LANGUAGES, type LeadResponse, type NextStep, nextStep, ownName, type ReadReply, readReplySchema, REGISTRATION_LINK, type RegistrationEmail, stageOf } from "@testabc/shared";
import { callAi } from "../../../core/aiClient/aiClient";
import { audit, db, DbError, maybe, must } from "../../../core/db/db";
import { loadEnv } from "../../../core/env/env";
import { AppError } from "../../../core/errors/errors";
import { noteReply } from "../../campaigns/answer/answer";
import { openInvite } from "../../campaigns/invites/invites";
import { checkMailerReady, isAllowedTester, newMessageId, testInbox } from "../../campaigns/mailer/mailer";
import { linkOf } from "../../campaigns/members/members";
import { registrationEmail } from "../../registration/invitation/invitation";
import { giveKit } from "../../kit/service/kit.service";
import { registeredAt, registrationLink } from "../../registration/link/link";
import { welcomeEmail } from "../../registration/welcome/welcome";
import { makeTestCopy } from "../../testers/copy/copy";
import { findReplies } from "../inbox/inbox";
import { nudgeQueue, QUEUED } from "../queue/queue";
import type { SentEmail } from "../matchReply/matchReply";
import { replyText } from "../replyText/replyText";
import { threadSubject } from "../thread/thread";

const AI_TIMEOUT_MS = 120_000;
const TRACK_DAYS = 120;
const MAX_UNREAD = 10;
const MAX_CONTRACTS = 5;
const OLD_DRAFT = new AppError(409, "OLD_DRAFT", "This email is out of date, because the conversation has moved on. Reload the page and write it again.");
const NOT_APPROVED = new AppError(409, "NOT_APPROVED", "A person must read and approve this email first.");

export interface LeadEmail {
  id: string; business_id: string; direction: "out" | "in"; sent_by: "app" | "person" | null; address: string;
  subject: string; body: string; message_id: string | null; sent_at: string | null;
  approved_at: string | null; approved_by: string | null;
  response: string | null; response_level: string | null; response_quote: string | null; created_at: string;
  language: string | null; english: string | null; note: string | null;
  /** Where it is in the queue. Null for a draft, a reply, or an email that was passed on by hand. */
  delivery: "queued" | "sending" | "sent" | "failed" | null; delivery_error: string | null;
}

export const listEmails = async (id: string): Promise<LeadEmail[]> =>
  must(db().from("lead_emails").select("*").eq("business_id", id).order("sent_at", { nullsFirst: false }));

/** A lead that may be written to now. The database checks the most important rules again. */
export async function leadToEmail(id: string) {
  const lead = await maybe(db().from("businesses").select("*").eq("id", id).is("merged_into", null).maybeSingle());
  if (!lead) throw new AppError(404, "NOT_FOUND", "Business not found.");
  if (lead.opted_out_at) throw new AppError(409, "OPTED_OUT", "This business has opted out and cannot be emailed.");
  if (!lead.email) throw new AppError(409, "NO_EMAIL", "This lead has no email address.");
  // A partner can still be written to, because one that a person has marked as our partner still has to register.
  if (lead.closed_as === "declined") throw new AppError(409, "WRONG_STAGE", "This lead is closed. Open it again first.");
  const stage = stageOf(lead);
  if (!lead.is_test && (FAILURE_STAGES as readonly string[]).includes(stage)) throw new AppError(409, "WRONG_STAGE", "This company is on the failure list. It needs all its details and a score first.");
  if (!lead.is_test && stage === "needs_review") throw new AppError(409, "WRONG_STAGE", "Check what the sources disagree on first, then press \"The data is correct\".");
  return lead;
}

const withFooter = (body: string, language: Language) =>
  (Object.values(EMAIL_FOOTERS).some((footer) => body.includes(footer)) ? body : `${body.trim()}\n\n${EMAIL_FOOTERS[language]}`);

/** What only the AI's draft brings. A person's change keeps it as it was. */
interface Origin { language: Language; english: string | null; note: string | null }

/** Keeps the text. Any change needs a new check by a person, so an approval never covers words that nobody read. */
export async function saveDraft(id: string, text: EmailText, approvedBy: string | null = null, origin?: Origin, draftId?: string): Promise<LeadEmail> {
  const lead = await leadToEmail(id);
  const emails = await listEmails(id);
  // A reply can have replaced the draft while a person was reading the old one.
  if (draftId && emails.find((email) => !email.sent_at)?.id !== draftId) throw OLD_DRAFT;
  const now = new Date().toISOString();
  const old = origin ? { language: origin.language, body: null } : await maybe(db().from("lead_emails").select("language, body").eq("business_id", id).is("sent_at", null).maybeSingle());
  const link = !origin && REGISTRATION_LINK.exec(old?.body ?? "")?.[0];
  if (link && !text.body.includes(link)) throw new AppError(400, "LINK_MISSING", `The registration link is gone or changed. Put it back: ${link}`);
  const row = {
    // Once there is a conversation, its subject stays, or the email would start a new thread in the mailbox.
    ...origin, subject: threadSubject(emails, lead.name) ?? text.subject, address: lead.email, body: withFooter(text.body, (old?.language ?? "en") as Language), approved_by: approvedBy, approved_at: approvedBy && now,
  };
  const changed = await maybe(db().from("lead_emails").update(row).eq("business_id", id).is("sent_at", null).select("*").maybeSingle());
  const draft = changed ?? await must(db().from("lead_emails").insert({ ...row, business_id: id, direction: "out" }).select("*").single());
  await maybe(db().from("businesses").update({ email_step: approvedBy ? "approved" : "to_check", updated_at: now }).eq("id", id));
  return draft;
}

/** Contact data is not needed to write an email, so it is not given to the AI. */
const PRIVATE = /phone|mobile|fax|e-?mail|address|website pages read|@|\d{7,}/i;

type Lead = Awaited<ReturnType<typeof leadToEmail>>;

/** Everything we hold that helps to write to this company, with what was said until now. */
export async function askForEmail(lead: Lead, purpose: EmailPurpose, { language, note }: EmailOptions, { reply = null, ...more }: Partial<Pick<EmailContext, "reply" | "variant" | "oldDraft">> = {}): Promise<DraftedEmail> {
  const [emails, contracts] = await Promise.all([
    listEmails(lead.id),
    must(db().from("contracts").select("work, authority, given_text").eq("business_id", lead.copy_of ?? lead.id).order("created_at", { ascending: false }).limit(MAX_CONTRACTS)),
  ]);
  const sent = emails.filter((email) => email.sent_at);
  const context: EmailContext = {
    purpose, name: ownName(lead.name), kind: lead.kind, district: lead.district, state: lead.state, services: lead.services,
    details: String(lead.metadata).split("\n").filter((line) => !PRIVATE.test(line)).join("\n").slice(0, 2000),
    contracts: contracts.map((one) => ({ work: one.work, authority: one.authority, given: one.given_text })),
    language, note, reply, ...more,
    thread: sent.slice(-4).map(({ direction, body, english }) => ({ from: direction === "out" ? "us" : "them", body: (english ?? body).replace(REGISTRATION_LINK, "our registration page").slice(0, 2000) })),
  };
  return draftedEmailSchema.parse(await callAi("/emails/draft", context, AI_TIMEOUT_MS));
}

/** What comes next with one lead. Its whole conversation counts, whatever campaign it came from. */
export function stepOf(lead: Pick<Lead, "opted_out_at" | "closed_as" | "emailed_at">, emails: LeadEmail[]): NextStep {
  const group = lead.opted_out_at || lead.closed_as === "declined" ? "declined" : lead.closed_as ? "joined" : "waiting";
  return nextStep({ group, wasSent: Boolean(lead.emailed_at), sent: emails.filter((email) => email.sent_at).map(({ direction, response }) => ({ direction, response: response as LeadResponse | null })) });
}

/** The next email to a lead: an answer that fits what the last reply means, or one reminder without a reply. */
export async function writeNext(id: string, note: string | null, actor: string): Promise<LeadEmail> {
  const lead = await leadToEmail(id);
  const emails = await listEmails(id);
  const step = stepOf(lead, emails);
  if (step !== "answer" && step !== "remind") throw new AppError(409, "NO_FOLLOW_UP_NOW", "No follow-up can be written now. Send the first email, or wait for their reply.");
  const last = emails.filter((email) => email.sent_at).at(-1);
  return draftFollowUp(id, last?.direction === "in" ? last.response as LeadResponse : null, { language: null, note }, actor);
}

/** A person has read this text and finds it right. It is kept as approved, and nothing is sent. */
export async function approveDraft(id: string, text: EmailText, actor: string, draftId?: string): Promise<LeadEmail> {
  const draft = await saveDraft(id, text, actor, undefined, draftId);
  await audit(actor, "approve_email", "business", id, { emailId: draft.id });
  return draft;
}

/** The language of the last email we wrote, or the one the company has chosen. */
async function languageFor(id: string, chosen: string | null): Promise<Language> {
  const last = (await listEmails(id)).findLast((email) => email.direction === "out" && email.language);
  return LANGUAGES.find((one) => one === (last?.language ?? chosen)) ?? "en";
}

/** A new row and not a changed one, so that half-made edits of the old draft are not shown over this text. */
export async function replaceDraft(id: string, { english, ...text }: DraftedEmail, language: Language, note: string | null = null): Promise<LeadEmail> {
  await maybe(db().from("lead_emails").delete().eq("business_id", id).is("sent_at", null));
  return saveDraft(id, text, null, { language, english, note });
}

/** After registering: thanks, and the joining kit that we send. A person approves it like every email. */
export async function draftWelcome(id: string, chosen: Language | null, actor: string): Promise<LeadEmail> {
  const lead = await leadToEmail(id);
  const member = await maybe(db().from("members").select("id, chat_token").eq("business_id", id).is("opted_out_at", null).maybeSingle());
  if (!member) throw new AppError(409, "WRONG_STAGE", "This company has not registered yet.");
  const language = chosen ?? await languageFor(id, lead.language);
  // The gift is noted first, so the email never promises a kit that the budget does not have.
  const gifts = await giveKit(member.id);
  const page = (name: string) => new URL(`/${name}/${member.chat_token}`, loadEnv().UI_URL).href;
  const draft = await replaceDraft(id, welcomeEmail(language, ownName(lead.name), gifts, { board: page("leaderboard"), chat: page("chat") }), language);
  await audit(actor, "draft_welcome", "business", id, { language, gifts });
  return draft;
}

/**
 * Writes the email with the private registration link. The AI writes a message from what they answered, and code adds
 * the link, which the AI never sees. It is a draft like every other, so a person reads and approves it.
 */
export async function draftRegistration(id: string, { language: chosen, note }: RegistrationEmail, actor: string): Promise<LeadEmail> {
  const lead = await leadToEmail(id);
  if (await registeredAt(id)) throw new AppError(409, "ALREADY_REGISTERED", "This company has already registered.");
  const language = chosen ?? await languageFor(id, lead.language);
  // Without the AI a fixed message takes its place. A company that said yes must not wait for its link.
  const message = await askForEmail(lead, "register", { language, note }).catch((error: unknown) => {
    console.error("registration message not written by the AI:", error instanceof Error ? error.message : error);
    return null;
  });
  // The link of a running campaign comes first, so that the campaign counts the join.
  const invite = await openInvite(id);
  const link = invite ? linkOf(invite.token) : await registrationLink(id, language);
  const draft = await replaceDraft(id, registrationEmail(language, ownName(lead.name), link, message), language, note);
  await audit(actor, "draft_registration", "business", id, { language, writtenByAi: message !== null });
  return draft;
}

/**
 * The next email after the first one, written from the whole conversation and from what the last reply means. `reply` is null when
 * they have not answered. It is a draft, so a person reads and approves it.
 */
export async function draftFollowUp(id: string, reply: LeadResponse | null, { language: chosen, note }: RegistrationEmail, actor: string): Promise<LeadEmail> {
  // A yes gets the email that explains the registration page.
  if (reply === "interested") return draftRegistration(id, { language: chosen, note }, actor);
  const lead = await leadToEmail(id);
  const language = chosen ?? await languageFor(id, lead.language);
  const { subject, body, english } = await askForEmail(lead, "follow_up", { language, note }, { reply });
  // The link of a running campaign comes first, so that the campaign counts the join.
  const invite = await openInvite(id);
  const link = invite ? linkOf(invite.token) : await registrationLink(id, language);
  const draft = await replaceDraft(id, { subject, body: followUpText(language, body, link), english: english && followUpText("en", english, link) }, language, note);
  await audit(actor, "draft_follow_up", "business", id, { language, reply });
  return draft;
}

/**
 * A follow-up that waits for a person was written before this reply, so it does not fit any more. It is written again from
 * what they said, or taken away after a no. Returns false when there was none.
 */
async function rewriteDraft(id: string, response: LeadResponse): Promise<boolean> {
  const lead = await maybe(db().from("businesses").select("closed_as, opted_out_at").eq("id", id).maybeSingle());
  const draft = (await listEmails(id)).find((email) => !email.sent_at);
  // A partner's draft is the welcome email, and that does not depend on a reply.
  if (!draft || !lead || lead.closed_as || await registeredAt(id)) return false;
  if (response === "not_interested" || lead.opted_out_at) {
    await maybe(db().from("lead_emails").delete().eq("id", draft.id).is("sent_at", null));
    await maybe(db().from("businesses").update({ email_step: null }).eq("id", id));
  } else await draftFollowUp(id, response, { language: null, note: draft.note ?? null }, "system");
  return true;
}

/** They said yes, so the registration email waits for a person to approve it. They become our partner by registering, not by this. */
async function inviteToRegister(id: string): Promise<void> {
  const lead = await maybe(db().from("businesses").select("closed_as, opted_out_at").eq("id", id).maybeSingle());
  if (!lead || lead.closed_as || lead.opted_out_at || await registeredAt(id)) return;
  // Every campaign email has the link, so there the first yes gets an answer in any case. Without a campaign, a link that
  // we sent before is enough. Another yes needs no second answer.
  const emails = (await listEmails(id)).filter((email) => email.sent_at);
  const answered = await openInvite(id)
    ? emails.filter((email) => email.direction === "in" && email.response === "interested").length > 1
    : emails.some((email) => email.direction === "out" && REGISTRATION_LINK.test(email.body));
  if (answered) return;
  await draftRegistration(id, { language: null, note: null }, "system");
}

/**
 * A person takes the approved text and passes it on, so the app itself sends nothing. From then on it counts as
 * sent, and a reply can be recorded. The same rules hold: only an approved text, and only for an allowed tester.
 */
export async function passOn(id: string, actor: string): Promise<{ text: string }> {
  const lead = await leadToEmail(id);
  if (!lead.is_test) throw new AppError(403, "REAL_BUSINESS_CANNOT_BE_MESSAGED", "This is a real business, so its email is only a preview.");
  if (!isAllowedTester(lead.email)) throw new AppError(403, "NOT_ALLOWED", "This address is not in ALLOWED_TEST_EMAILS.");
  const now = new Date().toISOString();
  const emails = await listEmails(id);
  const draft = emails.find((email) => !email.sent_at);
  if (!draft?.approved_at) throw NOT_APPROVED;
  if (!lead.closed_as && isOutdated(draft, emails)) throw OLD_DRAFT;
  const passed = await maybe(db().from("lead_emails").update({ sent_at: now, sent_by: "person" })
    .eq("id", draft.id).is("sent_at", null).select("id").maybeSingle());
  if (!passed) throw new AppError(409, "ALREADY_SENT", "This email was already passed on. Reload the page.");
  await maybe(db().from("businesses").update({ emailed_at: now, email_step: null, updated_at: now }).eq("id", id));
  await audit(actor, "pass_on_email", "business", id, { emailId: draft.id });
  return { text: `${draft.subject}\n\n${draft.body}` };
}

/**
 * Puts the approved email of a real company on its test copy, so that the copy can be written to in its place. The words
 * stay as the person approved them. Only a registration link is changed, because it must open the page of the copy.
 */
async function moveToCopy(lead: Lead, inbox: string): Promise<Lead> {
  const draft = (await listEmails(lead.id)).find((email) => !email.sent_at);
  if (!draft?.approved_at) throw NOT_APPROVED;
  if (await registeredAt(lead.id)) throw new AppError(409, "ALREADY_REGISTERED", "This company has already registered.");
  const copy = await makeTestCopy(lead.id, inbox);
  if (copy.emailed_at) throw new AppError(409, "COPY_IN_USE", "The test copy of this company has a conversation already. Go on there.");
  const language = LANGUAGES.find((one) => one === draft.language) ?? "en";
  const link = REGISTRATION_LINK.exec(draft.body)?.[0];
  const body = link ? draft.body.replaceAll(link, await registrationLink(copy.id, language)) : draft.body;
  await maybe(db().from("lead_emails").delete().eq("business_id", copy.id).is("sent_at", null));
  await saveDraft(copy.id, { subject: draft.subject, body }, draft.approved_by, { language, english: draft.english, note: draft.note });
  return leadToEmail(copy.id);
}

/**
 * Puts an approved email in the queue, always for our own test inbox. For a real company its test copy is written to, so the company
 * itself is never contacted. Returns the lead that has the conversation from now on.
 */
export async function sendDraft(id: string, actor: string): Promise<{ leadId: string }> {
  const inbox = checkMailerReady();
  const asked = await leadToEmail(id);
  const lead = asked.is_test ? asked : await moveToCopy(asked, inbox);
  if (!isAllowedTester(lead.email)) throw new AppError(403, "NOT_ALLOWED", "This address is not in ALLOWED_TEST_EMAILS.");
  const emails = await listEmails(lead.id);
  const draft = emails.find((email) => !email.sent_at);
  if (!draft?.approved_at) throw NOT_APPROVED;
  if (!lead.closed_as && isOutdated(draft, emails)) throw OLD_DRAFT;
  const [now, messageId] = [new Date().toISOString(), newMessageId()];
  // The database guard runs here, before anything can leave, and a second click finds no draft.
  const claimed = await maybe(db().from("lead_emails").update({ sent_at: now, sent_by: "app", message_id: messageId, address: inbox, ...QUEUED })
    .eq("id", draft.id).is("sent_at", null).select("id").maybeSingle());
  if (!claimed) throw new AppError(409, "ALREADY_SENT", "This email was already sent. Reload the page.");
  await maybe(db().from("businesses").update({ emailed_at: now, email_step: null, updated_at: now }).eq("id", lead.id));
  nudgeQueue();
  await audit(actor, "send_to_test_inbox", "business", id, { emailId: draft.id, leadId: lead.id });
  return { leadId: lead.id };
}

/** Reads what a stored reply says. A clear yes prepares the registration email. No answer closes a lead or makes a partner. */
async function readStored(email: Pick<LeadEmail, "id" | "business_id" | "body" | "sent_at">): Promise<void> {
  const stopped = { response: "not_interested", level: "high", quote: email.body.split("\n")[0] ?? null, wantsNoMore: true } as const;
  let reading: ReadReply = isStop(email.body)
    ? { ...stopped, language: null, english: null }
    : readReplySchema.parse(await callAi("/emails/read", { text: email.body }, AI_TIMEOUT_MS));
  // A request to stop in other words or another language is an opt-out too. In doubt, not writing again is the safe side.
  if (reading.wantsNoMore || (reading.english && isStop(reading.english))) {
    reading = { ...reading, ...stopped };
    await maybe(db().from("businesses").update({ opted_out_at: new Date().toISOString() }).eq("id", email.business_id).is("opted_out_at", null));
  }
  await maybe(db().from("lead_emails").update({
    response: reading.response, response_level: reading.level, response_quote: reading.quote, language: reading.language, english: reading.english,
  }).eq("id", email.id));
  // An older reply that is read late must not replace the newest answer.
  const newest = await maybe(db().from("businesses").update({
    response: reading.response, response_level: reading.level, updated_at: new Date().toISOString(),
  }).eq("id", email.business_id).lte("responded_at", email.sent_at).select("id").maybeSingle());
  if (newest || reading.wantsNoMore) await noteReply(email.business_id, email.body, reading);
  // The reading is saved already. If the email cannot be written now, a person can still do it with the button.
  if (!newest) return;
  try {
    if (await rewriteDraft(email.business_id, reading.response)) return;
    if (reading.response === "interested" && reading.level !== "low") await inviteToRegister(email.business_id);
  } catch (error) {
    console.error("follow-up not written:", error instanceof Error ? error.message : error);
  }
}

interface NewReply { from: string | null; subject: string; text: string; messageId: string | null; date: Date }

/** Stores the reply first, so that it is never lost when the AI is not available. Returns false if we already had it. */
export async function recordReply(id: string, reply: NewReply, actor: string): Promise<boolean> {
  const lead = await maybe(db().from("businesses").select("id, email, emailed_at, opted_out_at, responded_at").eq("id", id).is("merged_into", null).maybeSingle());
  if (!lead) throw new AppError(404, "NOT_FOUND", "Business not found.");
  if (!lead.emailed_at) throw new AppError(409, "WRONG_STAGE", "This lead was not emailed yet.");
  const sentAt = reply.date.toISOString();
  const row = {
    business_id: id, direction: "in", address: reply.from ?? lead.email ?? "unknown", subject: reply.subject.slice(0, 300),
    body: (replyText(reply.text) || reply.text.trim() || "(empty)").slice(0, 20_000), message_id: reply.messageId, sent_at: sentAt,
  };
  let stored: LeadEmail;
  try {
    stored = await must(db().from("lead_emails").insert(row).select("*").single());
  } catch (error) {
    if (error instanceof DbError && error.code === "23505") return false;
    throw error;
  }
  const isNewest = !lead.responded_at || new Date(lead.responded_at) <= reply.date;
  await maybe(db().from("businesses").update({
    ...(isNewest && { responded_at: sentAt, response: null, response_level: null }),
    // Saved before the AI is asked: an opt-out must hold whatever happens next.
    ...(isStop(row.body) && !lead.opted_out_at && { opted_out_at: new Date().toISOString() }),
    updated_at: new Date().toISOString(),
  }).eq("id", id));
  await audit(actor, "lead_reply", "business", id, { emailId: stored.id });
  await readStored(stored).catch((error: unknown) => console.error("reply not read yet:", error instanceof Error ? error.message : error));
  return true;
}

/** Replies that were stored while the AI was not available. */
export async function readUnread(): Promise<void> {
  const rows = await must(db().from("lead_emails").select("id, business_id, body, sent_at").eq("direction", "in").is("response", null)
    .order("sent_at").limit(MAX_UNREAD));
  for (const row of rows) await readStored(row);
}

let checking: Promise<number> | null = null;

/** Looks for new replies in the inbox. Returns how many were found. Two checks at once share one result. */
export function checkInbox(): Promise<number> {
  checking ??= check().finally(() => { checking = null; });
  return checking;
}

async function check(): Promise<number> {
  if (!loadEnv().IMAP_URL) throw new AppError(503, "INBOX_NOT_SET_UP", "The inbox is not set up. Add IMAP_URL to backend/.env, or paste the reply.");
  const since = new Date(Date.now() - TRACK_DAYS * 86_400_000).toISOString();
  const emails = await must(db().from("lead_emails").select("business_id, direction, address, message_id, sent_at, businesses(name)")
    .gt("sent_at", since).order("sent_at", { ascending: false }).limit(1000));
  // Every company shares our test inbox, so there only the header can say which email was answered. Without this rule any
  // other email from that address would count as a reply. Earlier replies are in the list, because people also answer those.
  const inbox = testInbox();
  const sent: SentEmail[] = emails.map(({ businesses, ...email }) => ({ ...email, name: (businesses as unknown as { name: string } | null)?.name, address: email.direction === "in" || email.address.toLowerCase() === inbox ? "" : email.address }));
  let found = 0;
  if (emails.some((email) => email.direction === "out")) {
    // Our own emails count as known, because a tester can be the owner of this mailbox.
    const known = new Set(emails.flatMap((email) => (email.message_id ? [email.message_id as string] : [])));
    const replies = await findReplies(sent, known).catch((error: unknown) => {
      console.error("inbox", error);
      throw new AppError(502, "INBOX_FAILED", "The inbox could not be opened. Check IMAP_URL in backend/.env.");
    });
    for (const { businessId, ...reply } of replies.sort((a, b) => a.date.getTime() - b.date.getTime())) {
      if (await recordReply(businessId, reply, "inbox")) found++;
    }
  }
  await readUnread().catch((error: unknown) => console.error("replies not read yet:", error instanceof Error ? error.message : error));
  return found;
}
