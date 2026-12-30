export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/**
 * Runs work on every item, at most `limit` at a time. A new one starts as soon as any of them ends.
 * When one breaks, no new one starts, and the others end first. So nothing goes on in the background.
 */
export async function forEachLimited<T>(items: Iterable<T> | AsyncIterable<T>, limit: number, work: (item: T) => Promise<void>): Promise<void> {
  const source = Symbol.asyncIterator in items ? items[Symbol.asyncIterator]() : items[Symbol.iterator]();
  const errors: unknown[] = [];
  const worker = async () => {
    while (errors.length === 0) {
      const next = await source.next();
      if (next.done || errors.length > 0) return;
      try {
        await work(next.value);
      } catch (error) {
        errors.push(error);
      }
    }
  };
  await Promise.all(Array.from({ length: limit }, worker));
  if (errors.length > 0) throw errors[0];
}

/** Pages differ only in spacing from what we extract, so compare without any spaces. */
export const squash = (text: string) => text.replace(/\s+/g, "").toLowerCase();
