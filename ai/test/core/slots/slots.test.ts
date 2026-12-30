import { expect, it } from "vitest";
import { slots } from "../../../src/core/slots/slots";

it("runs no more than allowed at once, and gives a place back after a failure", async () => {
  const inSlot = slots(() => 3);
  let busy = 0;
  let most = 0;
  const work = (i: number) => inSlot(async () => {
    most = Math.max(most, ++busy);
    await new Promise((done) => setTimeout(done, 2));
    busy--;
    if (i % 4 === 0) throw new Error("no");
    return i;
  });
  const ends = await Promise.allSettled(Array.from({ length: 20 }, (_, i) => work(i)));
  expect([most, busy, ends.filter((end) => end.status === "fulfilled").length]).toEqual([3, 0, 15]);
});
