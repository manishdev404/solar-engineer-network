import { emailOptionsSchema, emailSuggestionSchema, emailTextSchema, isOutdated, pastedReplySchema, registrationEmailSchema } from "@testabc/shared";
import { Router } from "express";
import { z } from "zod";
import { db, maybe } from "../../../core/db/db";
import { loadEnv } from "../../../core/env/env";
import { AppError } from "../../../core/errors/errors";
import { idParam } from "../../../core/params/params";
import { testInbox } from "../../campaigns/mailer/mailer";
import { kitOf } from "../../kit/service/kit.service";
import { registrationLink, registrationOf } from "../../registration/link/link";
import { copyOf } from "../../testers/copy/copy";
import { approveDraft, checkInbox, draftRegistration, draftWelcome, listEmails, passOn, recordReply, saveDraft, sendDraft, stepOf, writeNext } from "../service/emails.service";
import { retryEmail } from "../queue/queue";
import { chooseOption, listOptions, rewriteOption, writeOptions } from "../options/options";

export const emailRoutes = Router();
/** With the draft that the person was reading, so that newer words are never replaced by older ones. */
const readTextSchema = emailTextSchema.extend({ draftId: z.uuid().optional() });
const optionParam = (req: { params: Record<string, unknown> }) => z.uuid().parse(req.params.optionId);

emailRoutes.get("/leads/:id/emails", async (req, res) => {
  const id = idParam(req);
  const [all, registration, kit, copy, lead] = await Promise.all([
    listEmails(id), registrationOf(id), kitOf(id), copyOf(id), maybe(db().from("businesses").select("opted_out_at, closed_as, emailed_at").eq("id", id).maybeSingle()),
  ]);
  if (!lead) throw new AppError(404, "NOT_FOUND", "Business not found.");
  const emails = all.filter((email) => email.sent_at || lead.closed_as || !isOutdated(email, all));
  res.json({ emails, step: stepOf(lead, all), registration, kit, copy, sendTo: testInbox(), inboxReady: Boolean(loadEnv().IMAP_URL) });
});

/** The four first emails to choose from. */
emailRoutes.get("/leads/:id/email-options", async (req, res) => {
  res.json(await listOptions(idParam(req)));
});

emailRoutes.post("/leads/:id/email-options", async (req, res) => {
  await writeOptions(idParam(req), req.userId ?? "system");
  res.status(201).json({ ok: true });
});

emailRoutes.post("/leads/:id/email-options/:optionId/rewrite", async (req, res) => {
  await rewriteOption(idParam(req), optionParam(req), emailSuggestionSchema.parse(req.body).suggestion, req.userId ?? "system");
  res.json({ ok: true });
});

emailRoutes.post("/leads/:id/email-options/:optionId/choose", async (req, res) => {
  res.status(201).json(await chooseOption(idParam(req), optionParam(req), req.userId ?? "system"));
});

/** The next email after the first one, from what they answered. */
emailRoutes.post("/leads/:id/emails/follow-up", async (req, res) => {
  res.status(201).json(await writeNext(idParam(req), emailOptionsSchema.parse(req.body ?? {}).note, req.userId ?? "system"));
});

emailRoutes.put("/leads/:id/emails/draft", async (req, res) => {
  const { draftId, ...text } = readTextSchema.parse(req.body);
  res.json(await saveDraft(idParam(req), text, null, undefined, draftId));
});

emailRoutes.post("/leads/:id/emails/approve", async (req, res) => {
  const { draftId, ...text } = readTextSchema.parse(req.body);
  res.json(await approveDraft(idParam(req), text, req.userId ?? "system", draftId));
});

/** Makes the private link of a company, so that a person can look at its registration page before any email. */
emailRoutes.post("/leads/:id/registration-link", async (req, res) => {
  const id = idParam(req);
  const lead = await maybe(db().from("businesses").select("language").eq("id", id).is("merged_into", null).maybeSingle());
  if (!lead) throw new AppError(404, "NOT_FOUND", "Business not found.");
  res.status(201).json({ link: (await registrationOf(id)).link ?? await registrationLink(id, lead.language ?? "en") });
});

/** The email with the private link to the registration page. */
emailRoutes.post("/leads/:id/emails/registration", async (req, res) => {
  res.status(201).json(await draftRegistration(idParam(req), registrationEmailSchema.parse(req.body ?? {}), req.userId ?? "system"));
});

/** The thank-you email for a company that has registered, with what is in its joining kit. */
emailRoutes.post("/leads/:id/emails/welcome", async (req, res) => {
  res.status(201).json(await draftWelcome(idParam(req), null, req.userId ?? "system"));
});

/** A person copies the approved email and passes it on. Nothing is sent from here. */
emailRoutes.post("/leads/:id/emails/passed-on", async (req, res) => {
  res.json(await passOn(idParam(req), req.userId ?? "system"));
});

/** Goes to our own test inbox. The answer names the lead that has the conversation: for a real company, its test copy. */
emailRoutes.post("/leads/:id/emails/send", async (req, res) => {
  res.json(await sendDraft(idParam(req), req.userId ?? "system"));
});

/** A reply that came to another mailbox, or on the phone. */
emailRoutes.post("/leads/:id/emails/reply", async (req, res) => {
  const { text } = pastedReplySchema.parse(req.body);
  await recordReply(idParam(req), { from: null, subject: "Pasted reply", text, messageId: null, date: new Date() }, req.userId ?? "system");
  res.status(201).json({ ok: true });
});

/** An email that the mail server did not take goes back into the queue. */
emailRoutes.post("/emails/:id/retry", async (req, res) => {
  await retryEmail(idParam(req));
  res.json({ ok: true });
});

emailRoutes.post("/emails/check", async (_req, res) => {
  res.json({ found: await checkInbox() });
});
