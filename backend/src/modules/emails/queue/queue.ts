import { db, maybe, must } from "../../../core/db/db";
import { AppError } from "../../../core/errors/errors";
import { sendToTestInbox, testInbox } from "../../campaigns/mailer/mailer";
import { type ThreadEmail, threadIds } from "../thread/thread";

/** A mail server allows only a few connections at the same time. */
const AT_ONCE = 3;
const MAX_TRIES = 3;
/** What an email gets when it enters the queue. It is in the database, so a stop of the server loses none. */
export const QUEUED = { delivery: "queued", delivery_tries: 0, delivery_error: null } as const;

interface Waiting {
  id: string; business_id: string; subject: string; body: string; message_id: string; sent_at: string; delivery_tries: number;
  businesses: { name: string; opted_out_at: string | null };
}

const update = (id: string, change: Record<string, unknown>) => maybe(db().from("lead_emails").update(change).eq("id", id));

/** Everything that was said with this company, so that a follow-up arrives below it and not as a new thread. */
async function threadOf({ id, business_id, subject, sent_at, businesses }: Waiting): Promise<string[]> {
  const emails = await must(db().from("lead_emails").select("id, direction, subject, message_id, sent_at").eq("business_id", business_id)) as (ThreadEmail & { id: string })[];
  return threadIds({ subject, sent_at }, emails.filter((one) => one.id !== id), businesses.name);
}

/** Returns false when the mail server did not take it. */
async function sendOne(email: Waiting): Promise<boolean> {
  const claimed = await maybe(db().from("lead_emails").update({ delivery: "sending" }).eq("id", email.id).eq("delivery", "queued").select("id").maybeSingle());
  if (!claimed) return true;
  // They can have opted out while it was waiting.
  if (email.businesses.opted_out_at) {
    await update(email.id, { delivery: "failed", delivery_error: "They opted out before it was sent." });
    return true;
  }
  try {
    await sendToTestInbox({ about: email.businesses.name, subject: email.subject, text: email.body, messageId: email.message_id, thread: await threadOf(email) });
  } catch (error) {
    console.error("email not sent:", error instanceof Error ? error.message : error);
    const tries = email.delivery_tries + 1;
    await update(email.id, { delivery: tries < MAX_TRIES ? "queued" : "failed", delivery_tries: tries, delivery_error: "The mail server did not take it." });
    return false;
  }
  await update(email.id, { delivery: "sent", delivery_error: null });
  return true;
}

async function work(): Promise<void> {
  // A server without email settings leaves the emails to one that has them. Both can use the same database.
  if (!testInbox()) return;
  for (;;) {
    const waiting = await must(db().from("lead_emails").select("id, business_id, subject, body, message_id, sent_at, delivery_tries, businesses(name, opted_out_at)")
      .eq("delivery", "queued").order("sent_at").limit(AT_ONCE)) as unknown as Waiting[];
    if (waiting.length === 0) return;
    const results = await Promise.all(waiting.map(sendOne));
    // The mail server may be down, so the next try is at the next turn and not at once.
    if (results.includes(false)) return;
  }
}

let working: Promise<void> | null = null;
let isAskedAgain = false;

/** Sends what is waiting. Two calls share one worker, and an email that comes in at its end is not forgotten. */
export function workQueue(): Promise<void> {
  if (working) { isAskedAgain = true; return working; }
  working = work().finally(() => {
    working = null;
    if (isAskedAgain) { isAskedAgain = false; nudgeQueue(); }
  });
  return working;
}

/** For the moment after an email was put in the queue. Nobody waits for it. */
export function nudgeQueue(): void {
  workQueue().catch((error: unknown) => console.error("email queue:", error instanceof Error ? error.message : error));
}

/** After a start: what was being sent when the server stopped is sent again. It keeps its message id, so it is the same email. */
export const resumeQueue = async () => testInbox() && maybe(db().from("lead_emails").update({ delivery: "queued" }).eq("delivery", "sending"));

/** A person asks for another try. */
export async function retryEmail(id: string): Promise<void> {
  const again = await maybe(db().from("lead_emails").update(QUEUED).eq("id", id).eq("delivery", "failed").select("id").maybeSingle());
  if (!again) throw new AppError(409, "NOT_FAILED", "This email is not waiting for another try. Reload the page.");
  nudgeQueue();
}
