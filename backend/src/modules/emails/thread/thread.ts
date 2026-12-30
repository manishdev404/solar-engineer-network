import { subjectTag } from "../matchReply/matchReply";

/** An email of a conversation that has left or arrived. */
export interface ThreadEmail { direction: string; subject: string; message_id: string | null; sent_at: string | null }

const RE = /^\s*(re|aw|fw|fwd)\s*:\s*/i;
const TAG = /^\s*\[TEST: [^\]]*\]\s*/;
export const isReply = (subject: string) => /^re:/i.test(subject);

/** The subject alone, without "Re:" and without the company that code puts in front. */
function bare(subject: string, name: string): string {
  let text = subject.trim();
  for (let before = ""; before !== text;) {
    before = text;
    text = text.replace(RE, "");
    text = (text.startsWith(subjectTag(name)) ? text.slice(subjectTag(name).length) : text.replace(TAG, "")).trim();
  }
  return text;
}

const inOrder = (emails: ThreadEmail[]) => emails.filter((one) => one.sent_at).sort((a, b) => Date.parse(a.sent_at ?? "") - Date.parse(b.sent_at ?? ""));
/** The email that the next one answers. A pasted reply has no id, so it cannot be answered in a mailbox. */
const lastOf = (emails: ThreadEmail[]) => { const sent = inOrder(emails); return sent.findLast((one) => one.message_id) ?? sent.findLast((one) => one.direction === "out"); };

/** Mail programs keep emails together only with the same subject. Null when this is the first email. */
export function threadSubject(emails: ThreadEmail[], name: string): string | null {
  const last = lastOf(emails);
  return last ? `Re: ${bare(last.subject, name)}` : null;
}

/** The ids of the emails before this one in the same thread, oldest first. A first email of a campaign starts a new thread. */
export function threadIds(email: { subject: string; sent_at: string }, others: ThreadEmail[], name: string): string[] {
  if (!isReply(email.subject)) return [];
  const topic = bare(email.subject, name);
  return inOrder(others).filter((one) => Date.parse(one.sent_at ?? "") < Date.parse(email.sent_at) && bare(one.subject, name) === topic)
    .flatMap((one) => (one.message_id ? [one.message_id] : []));
}
