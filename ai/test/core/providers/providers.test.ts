import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { z } from "zod";

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.stubEnv("NVIDIA_AI_API_KEY", "nv-key");
  vi.stubEnv("LLM_PROVIDER", "groq");
  vi.stubEnv("GROQ_API_KEY", "groq-key");
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

const ok = () => Response.json({ choices: [{ message: { content: '{"n":1}' } }], usage: { prompt_tokens: 1, completion_tokens: 1 } });
const isNvidia = (url: unknown) => String(url).includes("nvidia");
async function ask() {
  // Loaded fresh, because the settings are read once.
  const { callStructured } = await import("../../../src/core/model/model");
  const work = callStructured({ tier: "fast", schema: z.object({ n: z.number() }), runId: null, node: "test", prompt: { name: "t", system: "", user: "" } });
  work.catch(() => {});
  await vi.runAllTimersAsync();
  return work;
}

it("asks NVIDIA first, with its own key and without thinking", async () => {
  const fetch = vi.fn(async (_url: unknown, _options: RequestInit) => ok());
  vi.stubGlobal("fetch", fetch);
  expect(await ask()).toEqual({ n: 1 });
  expect(fetch).toHaveBeenCalledTimes(1);
  const [url, options] = fetch.mock.calls[0]!;
  expect(isNvidia(url)).toBe(true);
  expect(options.headers).toMatchObject({ authorization: "Bearer nv-key" });
  expect(options.body).toContain('"enable_thinking":false');
});

it("goes to the backup when NVIDIA fails, with the backup's key, and leaves NVIDIA alone for a minute", async () => {
  const fetch = vi.fn(async (url: unknown, _options: RequestInit) => (isNvidia(url) ? new Response("gone", { status: 410 }) : ok()));
  vi.stubGlobal("fetch", fetch);
  expect(await ask()).toEqual({ n: 1 });
  expect(await ask()).toEqual({ n: 1 });
  expect(fetch.mock.calls.map(([url]) => isNvidia(url))).toEqual([true, false, false]);
  expect(fetch.mock.calls[1]![1].headers).toMatchObject({ authorization: "Bearer groq-key" });
  expect(fetch.mock.calls[1]![1].body).not.toContain("enable_thinking");
  vi.advanceTimersByTime(61_000);
  await ask();
  expect(isNvidia(fetch.mock.calls[3]![0])).toBe(true);
});

it("does not wait a second time after a timeout", async () => {
  const fetch = vi.fn(async (url: unknown) => { if (isNvidia(url)) throw new DOMException("slow", "TimeoutError"); return ok(); });
  vi.stubGlobal("fetch", fetch);
  expect(await ask()).toEqual({ n: 1 });
  expect(fetch).toHaveBeenCalledTimes(2);
});

it("asks Gemini only when the question allows it, and only as the backup for a list", async () => {
  vi.stubEnv("GEMINI_API_KEY", "gm-key");
  const { loadEnv } = await import("../../../src/core/env/env");
  const { providers } = await import("../../../src/core/providers/providers");
  const names = (...use: Parameters<typeof providers> extends [unknown, ...infer Rest] ? Rest : never) => providers(loadEnv(), ...use).map(({ name }) => name);
  expect(names("fast")).toEqual(["NVIDIA", "Groq"]);
  expect(names("smart")).toEqual(["NVIDIA", "Groq"]);
  expect(names("fast", "backup")).toEqual(["NVIDIA", "Gemini", "Groq"]);
  expect(names("fast", "first")).toEqual(["Gemini", "NVIDIA", "Groq"]);
});

it("goes back to a resting provider when the others have used up their limit", async () => {
  let slow = true;
  const fetch = vi.fn(async (url: unknown) => {
    if (!isNvidia(url)) return new Response("limit", { status: 429, headers: { "retry-after": "900" } });
    if (slow) { slow = false; throw new DOMException("slow", "TimeoutError"); }
    return ok();
  });
  vi.stubGlobal("fetch", fetch);
  const { TruncatedError } = await import("../../../src/core/model/model");
  // Too slow means that a shorter question is needed, whatever the backup said.
  await expect(ask()).rejects.toBeInstanceOf(TruncatedError);
  expect(await ask()).toEqual({ n: 1 });
});
