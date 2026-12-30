import type { RequestHandler } from "express";
import { noteReads, type Reads, versionOf, versionsNow } from "../tableChanges/tableChanges";

/** Somebody can change the database by hand, in Supabase. We do not see that, so no answer is kept for longer. */
const MAX_AGE_MS = 5 * 60_000;
const MAX_ANSWERS = 200;
/** In letters. A longer one is not kept, because the memory is shared with everything else. */
const MAX_LENGTH = 1_000_000;

interface Answer { text: string; reads: Reads; version: number; at: number }

/**
 * Keeps what the database said, and says it again until one of the tables behind it has changed.
 * It must stand behind the login check. Every staff member may see the same, so an answer fits all of them.
 */
export function answerCache(now: () => number = Date.now): RequestHandler {
  const answers = new Map<string, Answer>();
  return (req, res, next) => {
    if (req.method !== "GET") return next();
    const key = req.originalUrl;
    const kept = answers.get(key);
    if (kept && now() - kept.at < MAX_AGE_MS && kept.version === versionOf(kept.reads)) {
      res.set("x-cache", "hit").type("json").send(kept.text);
      return;
    }
    answers.delete(key);

    // From before the reading: if something changes in the middle, the answer is out of date at once.
    const before = versionsNow();
    void noteReads(() => new Promise<string | null>((done) => {
      const send = res.json.bind(res);
      res.json = (body: unknown) => {
        done(res.statusCode === 200 ? JSON.stringify(body) : null);
        return send(body);
      };
      res.once("close", () => done(null));
      next();
    })).then(({ result: text, reads }) => {
      if (text === null || text.length > MAX_LENGTH || !reads.whole || reads.tables.size === 0) return;
      answers.set(key, { text, reads, version: versionOf(reads, before), at: now() });
      const [oldest] = answers.keys();
      if (answers.size > MAX_ANSWERS && oldest !== undefined) answers.delete(oldest);
    });
  };
}
