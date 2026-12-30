import { randomUUID } from "node:crypto";
import { createTransport } from "nodemailer";
import { loadEnv } from "../../../core/env/env";
import { AppError } from "../../../core/errors/errors";
import { subjectTag } from "../../emails/matchReply/matchReply";

const TIMEOUT_MS = 20_000;

export function isAllowedTester(email: string | null): boolean {
  return email !== null && loadEnv().ALLOWED_TEST_EMAILS.includes(email.toLowerCase());
}

/** Our own test inbox, or null when sending is off. It must be on the list of allowed test addresses as well. */
export function testInbox(): string | null {
  const { SEND_TO_EMAILS, SMTP_URL, MAIL_FROM } = loadEnv();
  return SEND_TO_EMAILS && SMTP_URL && MAIL_FROM && isAllowedTester(SEND_TO_EMAILS) ? SEND_TO_EMAILS : null;
}

export function checkMailerReady(): string {
  const inbox = testInbox();
  if (!inbox) throw new AppError(403, "EMAILS_ARE_OFF", "Emails are switched off. To get them in your own inbox, set SEND_TO_EMAILS, SMTP_URL and MAIL_FROM in backend/.env, and add the same address to ALLOWED_TEST_EMAILS.");
  return inbox;
}

/** Made before sending, so that a reply finds its email. */
export const newMessageId = () => `<${randomUUID()}@${loadEnv().MAIL_FROM?.split("@")[1]?.replace(/[^\w.-]/g, "") || "localhost"}>`;

export interface TestMail { about: string; subject: string; text: string; messageId: string; /** The emails before it in the same thread, oldest first. */ thread?: string[] }

/**
 * Sends one email to our own test inbox. There is no parameter for a recipient on purpose: no caller, and no address
 * that was found on a page, can make an email go to anybody else.
 */
export async function sendToTestInbox({ about, subject, text, messageId, thread = [] }: TestMail): Promise<void> {
  const to = checkMailerReady();
  const { SMTP_URL, MAIL_FROM } = loadEnv();
  // "Re:" stays in front of the company, because mail programs look for it at the very start.
  const [, re = "", topic = subject] = /^(re:\s*)(.*)$/is.exec(subject) ?? [];
  const transport = createTransport({ url: SMTP_URL, connectionTimeout: TIMEOUT_MS, greetingTimeout: TIMEOUT_MS, socketTimeout: TIMEOUT_MS });
  try {
    await transport.sendMail({
      from: MAIL_FROM, to: { name: "", address: to }, subject: `${re && "Re: "}${subjectTag(about)} ${topic}`, text, messageId,
      ...(thread.length > 0 && { inReplyTo: thread.at(-1), references: thread }),
    });
  } finally {
    transport.close();
  }
}
