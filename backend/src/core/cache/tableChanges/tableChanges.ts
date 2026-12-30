import { AsyncLocalStorage } from "node:async_hooks";

/** What one answer was made of. `whole` is false when something was read that we cannot follow, such as a stored file. */
export interface Reads { tables: Set<string>; whole: boolean }
const reads = new AsyncLocalStorage<Reads>();

/** Goes up when a table changes. EVERYTHING goes up when we do not know which tables changed. */
const versions = new Map<string, number>();
const EVERYTHING = "*";
/** These are made of other tables. */
const VIEWS = ["leaderboard", "dataset_numbers"];
/** A function that only reads. Every other one can change several tables. */
const READ_ONLY_FUNCTIONS = ["find_duplicates", "committed_budget"];
type Versions = ReadonlyMap<string, number>;

const changed = (table: string) => versions.set(table, (versions.get(table) ?? 0) + 1);

/** The state of all tables at this moment. */
export const versionsNow = (): Versions => new Map(versions);
/** Equal numbers for the same reads mean that nothing in them has changed. */
export const versionOf = ({ tables }: Reads, at: Versions = versions): number =>
  (VIEWS.some((view) => tables.has(view)) ? [...at.keys()] : [EVERYTHING, ...tables]).reduce((sum, table) => sum + (at.get(table) ?? 0), 0);

/** Does the work and tells which tables it has read. */
export async function noteReads<T>(work: () => Promise<T> | T): Promise<{ result: T; reads: Reads }> {
  const mine: Reads = { tables: new Set(), whole: true };
  return { result: await reads.run(mine, work), reads: mine };
}

/** Supabase calls this for every question to the database, so no change can be forgotten. */
export function followChanges(send: typeof fetch = fetch): typeof fetch {
  return async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input);
    const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
    const [, name, fn] = /\/rest\/v1\/([^/]+)(?:\/([^/]+))?$/.exec(url.pathname) ?? [];
    const isRead = method === "GET" || method === "HEAD" || (name === "rpc" && READ_ONLY_FUNCTIONS.includes(fn ?? ""));
    if (isRead) {
      const mine = reads.getStore();
      if (mine && (!name || name === "rpc")) mine.whole = false;
      else if (mine && name) {
        mine.tables.add(name);
        // "businesses!inner(id, name)" reads a second table with the same question.
        for (const [, other] of (url.searchParams.get("select") ?? "").matchAll(/([a-z_]+)(?:![a-z_]+)*\(/g)) if (other) mine.tables.add(other);
      }
      return send(input, init);
    }
    try {
      return await send(input, init);
    } finally {
      // Also after an error, because the change can have arrived. Deleting a row can delete rows of other tables too.
      if (name) changed(name === "rpc" || method === "DELETE" ? EVERYTHING : name);
    }
  };
}
