import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { z } from "zod";
import { backend } from "../../../src/core/backendClient/backendClient";
import { callStructured, CostLimitError, setSpent, TruncatedError } from "../../../src/core/model/model";

beforeEach(() => { vi.useFakeTimers(); vi.spyOn(console, "log").mockImplementation(() => {}); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const answer = (content: string) => Response.json({
  choices: [{ message: { content } }], usage: { prompt_tokens: 500_000, completion_tokens: 0 },
});
const ask = (runId: string | null = null) => callStructured({
  tier: "fast", schema: z.object({ n: z.number() }), runId, node: "test", prompt: { name: "test", system: "", user: "" },
});
async function finish<T>(work: Promise<T>): Promise<T> {
  work.catch(() => {});
  await vi.runAllTimersAsync();
  return work;
}

it("asks again once with the problem, then uses the corrected answer", async () => {
  const fetch = vi.fn().mockResolvedValueOnce(answer('{"n":"x"}')).mockResolvedValueOnce(answer('{"n":1}'));
  vi.stubGlobal("fetch", fetch);
  expect(await finish(ask())).toEqual({ n: 1 });
  expect(fetch.mock.calls[1]?.[1].body).toContain("did not match the schema");
});

it("fails clearly after invalid JSON twice", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => answer("not json")));
  await expect(finish(ask())).rejects.toThrow("unusable answer twice");
  expect(fetch).toHaveBeenCalledTimes(2);
});

it("retries 429 and 500 three times, but not 400", async () => {
  const status = vi.fn(async () => new Response("busy", { status: 429 }));
  vi.stubGlobal("fetch", status);
  await expect(finish(ask())).rejects.toThrow("429");
  expect(status).toHaveBeenCalledTimes(3);
  const bad = vi.fn(async () => new Response("bad", { status: 400 }));
  vi.stubGlobal("fetch", bad);
  await expect(finish(ask())).rejects.toThrow("400");
  expect(bad).toHaveBeenCalledTimes(1);
});

it("never accepts a cut-off answer, even if it is valid JSON", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({
    choices: [{ message: { content: '{"n":1}' }, finish_reason: "length" }], usage: { prompt_tokens: 1, completion_tokens: 1 },
  })));
  await expect(finish(ask())).rejects.toBeInstanceOf(TruncatedError);
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("does not wait inside a run for a daily limit", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response("limit", { status: 429, headers: { "retry-after": "3600" } })));
  await expect(finish(ask())).rejects.toThrow("60 minutes");
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("stops a run at its cost limit without calling the provider", async () => {
  vi.stubGlobal("fetch", vi.fn());
  setSpent("run", 1);
  await expect(finish(ask("run"))).rejects.toBeInstanceOf(CostLimitError);
  expect(fetch).not.toHaveBeenCalled();
});

it("waits while the backend is down for a few seconds", async () => {
  const down = new TypeError("fetch failed", { cause: { code: "ECONNREFUSED" } });
  vi.stubGlobal("fetch", vi.fn().mockRejectedValueOnce(down).mockRejectedValueOnce(down).mockResolvedValue(Response.json([])));
  expect(await finish(backend.leads("r"))).toEqual([]);
  expect(fetch).toHaveBeenCalledTimes(3);
});

it("does not repeat a campaign that may already be saved", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed", { cause: { code: "ECONNRESET" } })));
  await expect(finish(backend.saveCampaign("r", {} as never))).rejects.toThrow("not reachable");
  expect(fetch).toHaveBeenCalledTimes(1);
});
