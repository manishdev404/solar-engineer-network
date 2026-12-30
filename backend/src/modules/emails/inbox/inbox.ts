import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import { loadEnv } from "../../../core/env/env";
import { matchReply, type SentEmail } from "../matchReply/matchReply";

const MAX_MAILS = 2000;
/** Automatic replies we looked at, so that they are not downloaded again at every check. */
const ignored = new Set<string>();
export interface Reply { businessId: string; from: string; subject: string; text: string; messageId: string; date: Date }

/**
 * Looks in the inbox for answers from the leads we wrote to. Of every other email only the sender, date and
 * header are looked at, and nothing of it is stored. No email is changed or marked as read.
 */
export async function findReplies(sent: SentEmail[], known: Set<string>): Promise<Reply[]> {
  const address = new URL(loadEnv().IMAP_URL ?? "");
  const client = new ImapFlow({
    host: address.hostname, port: Number(address.port || 993), secure: address.protocol === "imaps:", logger: false,
    auth: { user: decodeURIComponent(address.username), pass: decodeURIComponent(address.password) },
  });
  // Without this a dropped connection would end the whole backend.
  client.on("error", (error: unknown) => console.error("inbox connection", error));
  await client.connect();
  try {
    await client.mailboxOpen("INBOX", { readOnly: true });
    const since = new Date(Math.min(...sent.map((email) => Date.parse(email.sent_at))));
    const uids = ((await client.search({ since }, { uid: true })) || []).slice(-MAX_MAILS);
    if (uids.length === 0) return [];

    const found: { uid: number; businessId: string; from: string; messageId: string }[] = [];
    for await (const mail of client.fetch(uids, { envelope: true, uid: true }, { uid: true })) {
      const { from, inReplyTo, messageId, date, subject } = mail.envelope ?? {};
      const sender = from?.[0]?.address;
      if (!sender || !messageId || !date || known.has(messageId) || ignored.has(messageId)) continue;
      const businessId = matchReply({ from: sender, inReplyTo: inReplyTo ?? null, date: new Date(date), subject }, sent);
      if (businessId) found.push({ uid: mail.uid, businessId, from: sender, messageId });
    }
    const replies: Reply[] = [];
    for (const { uid, ...one } of found) {
      const mail = await client.fetchOne(uid, { source: true }, { uid: true });
      if (!mail || !mail.source) continue;
      const parsed = await simpleParser(mail.source);
      // "I am on holiday" and "could not be delivered" are written by machines, not by the lead.
      const auto = String(parsed.headers.get("auto-submitted") ?? "no").toLowerCase();
      if (auto !== "no" || /mailer-daemon|postmaster/i.test(one.from)) { ignored.add(one.messageId); continue; }
      replies.push({ ...one, subject: parsed.subject ?? "(no subject)", text: parsed.text ?? "", date: parsed.date ?? new Date() });
    }
    return replies;
  } finally {
    await client.logout().catch(() => client.close());
  }
}
