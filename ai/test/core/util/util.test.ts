import { expect, it } from "vitest";
import { openLine } from "../../../src/core/line/line";
import { forEachLimited } from "../../../src/core/util/util";

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

it("takes from a line until it is closed, also what arrives late, and each item once", async () => {
  const line = openLine([1]);
  const seen: number[] = [];
  const work = forEachLimited(line, 3, async (item) => { seen.push(item); await pause(1); });
  line.push(2);
  await pause(5);
  line.push(3);
  line.close();
  await work;
  expect(seen.sort()).toEqual([1, 2, 3]);
});

it("starts nothing new after a failure, and ends only when the others have ended", async () => {
  const started: number[] = [];
  let ended = 0;
  await expect(forEachLimited([1, 2, 3, 4, 5], 2, async (item) => {
    started.push(item);
    if (item === 1) throw new Error("broke");
    await pause(10);
    ended++;
  })).rejects.toThrow("broke");
  expect([started, ended]).toEqual([[1, 2], 1]);
});
