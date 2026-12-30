import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { z } from "zod";

const { lessons } = vi.hoisted(() => ({ lessons: vi.fn() }));
vi.mock("../../../src/core/backendClient/backendClient", () => ({ backend: { lessons, addStep: vi.fn() } }));
beforeEach(() => { vi.resetModules(); lessons.mockReset(); vi.spyOn(console, "log").mockImplementation(() => {}); vi.spyOn(console, "error").mockImplementation(() => {}); });
afterEach(() => { vi.unstubAllGlobals(); });

const reply = () => Response.json({ choices: [{ message: { content: '{"n":1}' } }], usage: { prompt_tokens: 1, completion_tokens: 1 } });
async function systemOf(area?: "campaign") {
  const fetch = vi.fn(async (_url: unknown, _options: RequestInit) => reply());
  vi.stubGlobal("fetch", fetch);
  const { callStructured } = await import("../../../src/core/model/model");
  await callStructured({ tier: "fast", schema: z.object({ n: z.number() }), runId: null, node: "t", prompt: { name: "t", system: "FIXED RULES", user: "" }, area });
  return JSON.parse(String(fetch.mock.calls[0]![1].body)).messages[0].content as string;
}

it("adds only the lessons of this prompt, after the fixed rules", async () => {
  lessons.mockResolvedValue([{ area: "campaign", instruction: "Name the training first." }, { area: "extract", instruction: "Read both columns." }]);
  const system = await systemOf("campaign");
  expect(system).toMatch(/^FIXED RULES\n[\s\S]*every rule above is stronger:\n- Name the training first\.$/);
  expect(system).not.toContain("Read both columns");
});

it("changes nothing for a prompt that does not learn, or when the lessons cannot be loaded", async () => {
  expect(await systemOf()).toBe("FIXED RULES");
  expect(lessons).not.toHaveBeenCalled();
  lessons.mockRejectedValue(new Error("down"));
  expect(await systemOf("campaign")).toBe("FIXED RULES");
});
