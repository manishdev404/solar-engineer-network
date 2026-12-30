/**
 * Lets work run at the same time, except when two pieces of it share a key: then they run one after the other, in the order they came.
 * All keys of one piece are taken in the same moment, so two pieces can never wait for each other.
 * It counts only inside one running service.
 */
export function turns() {
  const last = new Map<string, Promise<unknown>>();
  return async <T>(keys: string[], work: () => Promise<T>): Promise<T> => {
    const mine = Promise.all(keys.map((key) => last.get(key))).then(work);
    // The next one goes on, also when this one fails.
    const ended = mine.catch(() => {});
    for (const key of keys) last.set(key, ended);
    try {
      return await mine;
    } finally {
      for (const key of keys) if (last.get(key) === ended) last.delete(key);
    }
  };
}
