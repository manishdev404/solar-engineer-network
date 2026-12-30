import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { requestLimit } from "../../../src/core/requestLimit/requestLimit";

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

it("never starts more than the limit in any minute, and starts them all", async () => {
  const turn = requestLimit(40);
  const begin = Date.now();
  const starts: number[] = [];
  const all = Promise.all(Array.from({ length: 100 }, async () => { await turn(); starts.push(Date.now() - begin); }));
  await vi.runAllTimersAsync();
  await all;
  expect(starts).toHaveLength(100);
  for (const start of starts) expect(starts.filter((other) => other >= start && other < start + 60_000).length).toBeLessThanOrEqual(40);
  expect(Math.max(...starts)).toBe(120_000);
});
