import { loadEnv } from "../../core/env/env";
import { resumeQueue, workQueue } from "../emails/queue/queue";
import { checkInbox, readUnread } from "../emails/service/emails.service";
import { addMissingTrust } from "../leads/scoring/scoring";
import { learnFromNews } from "../learning/learnNow/learnNow";
import { continueRuns } from "../runs/continueRuns/continueRuns";

const EVERY_MS = 5 * 60_000;
/** Somebody may be waiting for a reply, so the inbox is looked at more often. */
const INBOX_EVERY_MS = 60_000;
/** Often, because somebody may be looking at a run that stands still. */
const RUNS_EVERY_MS = 15_000;
/** New emails are sent at once. This is for those that have to be tried again. */
const QUEUE_EVERY_MS = 30_000;

/** Small jobs that nobody should have to press a button for. A failed one is tried again at the next turn. */
async function turn(): Promise<void> {
  const jobs = [addMissingTrust, ...(loadEnv().IMAP_URL ? [] : [readUnread]), learnFromNews];
  for (const job of jobs) {
    await job().catch((error: unknown) => console.error(`background ${job.name}:`, error instanceof Error ? error.message : error));
  }
}

/** The inbox check also reads the replies that the AI could not read before. */
async function watchInbox(): Promise<void> {
  await checkInbox().catch((error: unknown) => console.error("background checkInbox:", error instanceof Error ? error.message : error));
  setTimeout(() => void watchInbox(), INBOX_EVERY_MS);
}

/** The next look comes only after this one has ended, so a run is never continued twice. */
async function watchRuns(): Promise<void> {
  await continueRuns().catch((error: unknown) => console.error("background continueRuns:", error instanceof Error ? error.message : error));
  setTimeout(() => void watchRuns(), RUNS_EVERY_MS);
}

async function watchQueue(): Promise<void> {
  await workQueue().catch((error: unknown) => console.error("background workQueue:", error instanceof Error ? error.message : error));
  setTimeout(() => void watchQueue(), QUEUE_EVERY_MS);
}

export function startBackground(): void {
  void resumeQueue().catch((error: unknown) => console.error("background resumeQueue:", error instanceof Error ? error.message : error)).then(watchQueue);
  void watchRuns();
  if (loadEnv().IMAP_URL) void watchInbox();
  void turn();
  setInterval(() => void turn(), EVERY_MS);
}
