import { backend } from "../backendClient/backendClient";
import type { Lead } from "../lead/lead";

/** The belt between two steps. The next step takes a company as soon as the step before has put it there. */
export interface Line<T> extends AsyncIterable<T> {
  push(item: T): void;
  /** Nothing more will come. What is on the belt is still taken. */
  close(): void;
}

export function openLine<T>(first: T[] = []): Line<T> {
  const items = [...first];
  const waiting: ((result: IteratorResult<T>) => void)[] = [];
  let closed = false;
  const next = () => new Promise<IteratorResult<T>>((give) => {
    if (items.length > 0) give({ value: items.shift() as T, done: false });
    else if (closed) give({ value: undefined, done: true });
    else waiting.push(give);
  });
  return {
    push(item) {
      const taker = waiting.shift();
      if (taker) taker({ value: item, done: false });
      else items.push(item);
    },
    close() {
      closed = true;
      for (const taker of waiting.splice(0)) taker({ value: undefined, done: true });
    },
    [Symbol.asyncIterator]: () => ({ next }),
  };
}

/** What a step gets when it works together with the other steps. Without it, a step does the whole run alone. */
export interface Place {
  /** The companies that arrive. One can come twice, when another record was found to be the same company. */
  ids: AsyncIterable<string>;
  /** Gives a company to the next step. */
  pass: (id: string) => void;
  /** Another step broke, so this one must stop too. */
  signal: AbortSignal;
}

/** The company as it is now, with everything that the step before has added. Null when it was joined with another one. */
export const freshLead = async (runId: string, id: string): Promise<Lead | null> =>
  (await backend.leads(runId, id)).find((lead) => lead.id === id) ?? null;
