/** `address` is empty when only the header may match. */
export interface SentEmail { business_id: string; address: string; message_id: string | null; sent_at: string; name?: string }
/** The start of every subject we send. */
export const subjectTag = (name: string) => `[TEST: ${name}]`;
export interface Incoming { from: string; inReplyTo: string | null; date: Date; subject?: string }

/** The lead that an incoming email belongs to: it answers one of our emails, or comes from an address we wrote to. */
export function matchReply(mail: Incoming, sent: SentEmail[]): string | null {
  const byHeader = mail.inReplyTo ? sent.find((email) => email.message_id === mail.inReplyTo) : undefined;
  if (byHeader) return byHeader.business_id;
  // Our subject names the company, which helps when the mail program does not say which email was answered.
  const named = new Set(sent.filter(({ name }) => name && mail.subject?.includes(subjectTag(name))).map((email) => email.business_id));
  if (named.size === 1) return [...named][0] ?? null;
  const before = sent.filter((email) => email.address.toLowerCase() === mail.from.toLowerCase() && new Date(email.sent_at) <= mail.date);
  const ids = new Set(before.map((email) => email.business_id));
  // One mailbox can belong to two firms. Then the header must decide, we do not guess.
  return ids.size === 1 ? [...ids][0] ?? null : null;
}
