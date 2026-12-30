import { expect, it } from "vitest";
import { turns } from "../../src/index";

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

it("lets work with the same key wait, in order, and other work run at the same time", async () => {
  const inTurn = turns();
  const log: string[] = [];
  const work = (name: string, ms: number) => async () => { log.push(`${name} starts`); await pause(ms); log.push(`${name} ends`); };
  await Promise.all([inTurn(["phone 1", "name a"], work("A", 30)), inTurn(["email 1"], work("B", 10)), inTurn(["name a", "email 1"], work("C", 1))]);
  expect(log).toEqual(["A starts", "B starts", "B ends", "A ends", "C starts", "C ends"]);
});

it("goes on after a failure, and gives everyone their own result", async () => {
  const inTurn = turns();
  const broken = inTurn(["a"], async () => { throw new Error("no"); });
  const next = inTurn(["a"], async () => 2);
  await expect(broken).rejects.toThrow("no");
  expect(await next).toBe(2);
});

it("never blocks two that need the same keys in another order", async () => {
  const inTurn = turns();
  const all = Array.from({ length: 50 }, (_, i) => inTurn(i % 2 ? ["a", "b"] : ["b", "a"], async () => i));
  expect(await Promise.all(all)).toHaveLength(50);
});
