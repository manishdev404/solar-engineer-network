import { sleep } from "../util/util";

const MINUTE_MS = 60_000;

/** Lets at most `perMinute` requests start in any minute. The others wait for their turn, in order. */
export function requestLimit(perMinute: number): () => Promise<void> {
  let starts: number[] = [];
  return async () => {
    const now = Date.now();
    starts = starts.filter((start) => start > now - MINUTE_MS);
    // Reserved before waiting, so that two callers never take the same place.
    const oldest = starts.length >= perMinute ? starts[starts.length - perMinute] : undefined;
    const start = oldest === undefined ? now : Math.max(now, oldest + MINUTE_MS);
    starts.push(start);
    if (start > now) await sleep(start - now);
  };
}
