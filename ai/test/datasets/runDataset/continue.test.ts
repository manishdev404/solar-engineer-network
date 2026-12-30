import { MemorySaver } from "@langchain/langgraph";
import { beforeEach, expect, it, vi } from "vitest";
import { backend } from "../../../src/core/backendClient/backendClient";
import { withProgress } from "../../../src/core/progress/progress";
import { callStructured } from "../../../src/core/model/model";
import { runDataset } from "../../../src/datasets/runDataset/runDataset";
import { completeLeads } from "../../../src/websites/completeLeads/completeLeads";
import { business, fakeFetcher, fixture, recipe, source } from "../../helpers/helpers";

vi.mock("../../../src/core/model/model", () => ({ callStructured: vi.fn(), searchReady: () => false, CostLimitError: class extends Error {}, TruncatedError: class extends Error {} }));
vi.mock("../../../src/core/backendClient/backendClient", () => ({ backend: { addStep: vi.fn(), saveLead: vi.fn(), updateDataset: vi.fn(), leads: vi.fn() } }));
vi.mock("../../../src/websites/completeLeads/completeLeads", () => ({ completeLeads: vi.fn() }));
const api = vi.mocked(backend);
const model = vi.mocked(callStructured);
const steps = () => api.addStep.mock.calls.map(([, step]) => step.summary);
const saved = () => api.saveLead.mock.calls.map(([lead]) => lead.business.name);
let saver: MemorySaver;
const start = (list: ReturnType<typeof source>, fetcher: ReturnType<typeof fakeFetcher>) =>
  withProgress("run", (progress) => runDataset("r", list, null, fetcher, progress), async () => saver);
/** The service is killed at the first line of the log that says this. */
const stopAt = (text: string) => api.addStep.mockImplementation(async (_run, step) => {
  if (step.summary.includes(text)) throw new Error("stopped");
});

beforeEach(() => {
  vi.resetAllMocks();
  saver = new MemorySaver();
  api.leads.mockResolvedValue([]);
  vi.mocked(completeLeads).mockResolvedValue([]);
  api.saveLead.mockResolvedValue({ businessId: "1", outcome: "created" });
});

it("continues with the companies that were not saved yet, without opening the list again", async () => {
  // One at a time, or the third company would be saved in the same moment as the second.
  vi.stubEnv("SAVES_AT_ONCE", "1");
  const list = source({ recipe: recipe() });
  const fetcher = fakeFetcher({ [list.url]: fixture("vendors.html") });
  const opened = vi.spyOn(fetcher, "fetchPage");
  // The second company of three is the last thing that happens before the stop.
  api.saveLead.mockResolvedValueOnce({ businessId: "1", outcome: "created" }).mockRejectedValueOnce(new Error("killed"));
  stopAt("Could not save");
  await expect(start(list, fetcher)).rejects.toThrow("stopped");
  const [, second] = saved();
  const reads = opened.mock.calls.length;
  expect(reads).toBeGreaterThan(0);

  api.addStep.mockReset();
  api.saveLead.mockClear();
  expect(await start(list, fetcher)).toBeNull();
  expect(opened).toHaveBeenCalledTimes(reads);
  expect(saved()).toHaveLength(2);
  expect(saved()[0]).toBe(second);
  expect(steps()[0]).toContain("where it stopped");
  expect(steps().join("\n")).toMatch(/Finished: \d new companies/);
  vi.unstubAllEnvs();
});

it("does not save again when only the lookups were left", async () => {
  const list = source({ recipe: recipe() });
  const fetcher = fakeFetcher({ [list.url]: fixture("vendors.html") });
  vi.mocked(completeLeads).mockRejectedValueOnce(new Error("killed"));
  await expect(start(list, fetcher)).rejects.toThrow("killed");
  api.saveLead.mockClear();
  expect(await start(list, fetcher)).toBeNull();
  expect(api.saveLead).not.toHaveBeenCalled();
  expect(completeLeads).toHaveBeenCalledTimes(2);
});

it("does not ask the AI again for the pieces and the plan that it had", async () => {
  const names = Array.from({ length: 900 }, (_, i) => `Solar Example Number ${i} Private Limited, a village road`);
  const list = source({ recipe: null, status: "draft" });
  const fetcher = fakeFetcher({ [list.url]: names.map((name) => `<p>${name}</p>`).join("") });
  const opened = vi.spyOn(fetcher, "fetchPage");
  let answers = 0;
  model.mockImplementation(async (options) => {
    if (options.node !== "scout") return recipe({ mode: "ai", requiredFields: ["name"] });
    answers++;
    const text = JSON.stringify(options.prompt);
    const name = names.find((one) => text.includes(one)) ?? "";
    return { businesses: [business({ name, evidenceText: name })] };
  });
  stopAt("to go");
  await expect(start(list, fetcher)).rejects.toThrow("stopped");
  const before = answers;
  const reads = opened.mock.calls.length;
  expect(reads).toBeGreaterThan(0);
  expect(before).toBeGreaterThan(0);

  api.addStep.mockReset();
  expect(await start(list, fetcher)).toBeNull();
  const together = answers;
  expect(opened).toHaveBeenCalledTimes(reads);
  expect(model.mock.calls.filter(([options]) => options.node !== "scout")).toHaveLength(1);

  // A run that nobody stopped asks exactly as often as the two halves together.
  answers = 0;
  saver = new MemorySaver();
  await start(list, fetcher);
  expect(together).toBe(answers);
  expect(before).toBeLessThan(answers);
});
