import { beforeEach, expect, it, vi } from "vitest";
import { backend } from "../../../src/core/backendClient/backendClient";
import { callStructured } from "../../../src/core/model/model";
import type { State } from "../../../src/graph/state/state";
import { planNode } from "../../../src/nodes/plan/planNode";

vi.mock("../../../src/core/model/model", () => ({ callStructured: vi.fn() }));
vi.mock("../../../src/core/backendClient/backendClient", () => ({ backend: { datasets: vi.fn(async () => []), updateRun: vi.fn(), addStep: vi.fn() } }));
const model = vi.mocked(callStructured);
const answer = {
  isSolarGoal: true, count: 10, businessTypes: [], districts: ["Warangal"], nearby: [] as string[], state: "Telangana", reliable: true, needs: [], wantsCampaign: true, notUsed: null,
  sourceIds: [], sourceNotes: [], searchQueries: [], reasoning: "r",
};
const nearbyOf = async (goal: string) => (await planNode({ runId: "r", goal } as State)).currentPlan?.nearby;

beforeEach(() => { vi.clearAllMocks(); vi.mocked(backend.datasets).mockResolvedValue([]); });

it("asks for the neighbours when the goal says near and the plan has none", async () => {
  model.mockResolvedValueOnce(answer).mockResolvedValueOnce({ districts: ["Hanumakonda", "Warangal", "Pune", "Jangaon"] });
  expect(await nearbyOf("Find 10 installers near Warangal")).toEqual(["Hanamkonda", "Jangaon"]);
  model.mockResolvedValueOnce(answer).mockRejectedValueOnce(new Error("AI is down"));
  expect(await nearbyOf("Find 10 installers near Warangal")).toEqual([]);
});

it("asks nothing more when neighbours are given or not wanted", async () => {
  model.mockResolvedValue(answer);
  expect(await nearbyOf("Find around 10 installers in Warangal")).toEqual([]);
  model.mockResolvedValue({ ...answer, nearby: ["Hanamkonda"] });
  expect(await nearbyOf("Find 10 installers near Warangal")).toEqual(["Hanamkonda"]);
  expect(model).toHaveBeenCalledTimes(2);
});
