import { MemorySaver } from "@langchain/langgraph";
import { expect, it, vi } from "vitest";
import { openProgress, withProgress } from "../../../src/core/progress/progress";

it("knows after a stop what was finished, and does it only once", async () => {
  const saver = new MemorySaver();
  const work = vi.fn(async () => ({ businesses: ["A"] }));
  const first = await openProgress("run", async () => saver);
  expect(first.resumed).toBe(false);
  await first.remember("piece 1", work);
  await first.keep("saved 1", "created");

  // A new start of the service knows nothing but what is in the store.
  const second = await openProgress("run", async () => saver);
  expect(second.resumed).toBe(true);
  expect(await second.remember("piece 1", work)).toEqual({ businesses: ["A"] });
  expect(second.recall("saved 1")).toBe("created");
  expect(second.recall("saved 2")).toBeUndefined();
  expect(work).toHaveBeenCalledTimes(1);
  expect((await openProgress("another run", async () => saver)).resumed).toBe(false);
});

it("removes what was kept when the work is done, but not when there was a problem or a stop", async () => {
  const saver = new MemorySaver();
  const load = async () => saver;
  const resumed = async () => (await openProgress("run", load)).resumed;
  await withProgress("run", async (progress) => { await progress.keep("a", 1); return "a problem"; }, load);
  expect(await resumed()).toBe(true);
  await expect(withProgress("run", async () => { throw new Error("stopped"); }, load)).rejects.toThrow("stopped");
  expect(await resumed()).toBe(true);
  await withProgress("run", async () => null, load);
  expect(await resumed()).toBe(false);
});

it("still does the work when the store cannot be used", async () => {
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  expect(await withProgress("run", async (progress) => progress.remember("a", async () => "done"), async () => { throw new Error("no database"); })).toBe("done");
  expect(error).toHaveBeenCalled();
});
