/** Lets only some pieces of one kind of work run at the same time. The others wait, in the order they came. */
export function slots(limit: () => number) {
  let busy = 0;
  const waiting: (() => void)[] = [];
  return async <T>(work: () => Promise<T>): Promise<T> => {
    // Whoever ends gives the place to the next one directly, so nobody can take it in between.
    if (busy >= limit()) await new Promise<void>((go) => waiting.push(go));
    else busy++;
    try {
      return await work();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else busy--;
    }
  };
}
