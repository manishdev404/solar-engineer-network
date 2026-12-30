import { MemorySaver } from "@langchain/langgraph";
import { noClasses } from "@testabc/shared";
import { beforeEach, expect, it, vi } from "vitest";
import { backend } from "../../src/core/backendClient/backendClient";
import { buildGraph, runGoal, wantCampaign } from "../../src/graph/graph";
import { trackRun } from "../../src/core/trackRun/trackRun";
import { callStructured } from "../../src/core/model/model";
import { createFetcher } from "../../src/tools/safeFetch/safeFetch";
import { fakeFetcher, fixture, lead, recipe, source } from "../helpers/helpers";

vi.mock("../../src/core/model/model", () => ({
  callStructured: vi.fn(), setSpent: vi.fn(), forgetSpent: vi.fn(), CostLimitError: class extends Error {},
}));
vi.mock("../../src/tools/safeFetch/safeFetch", () => ({ createFetcher: vi.fn() }));
vi.mock("../../src/core/backendClient/backendClient", () => ({
  BackendError: class extends Error {},
  backend: {
    addStep: vi.fn(), updateRun: vi.fn(), context: vi.fn(), leads: vi.fn(), datasets: vi.fn(), updateDataset: vi.fn(),
    saveLead: vi.fn(), saveChecks: vi.fn(), score: vi.fn(), saveCampaign: vi.fn(), known: vi.fn(), pick: vi.fn(),
  },
}));
vi.mock("../../src/tools/overture/openMap/openMap", () => ({ openMap: vi.fn(async () => { throw new Error("no map in this test"); }) }));
const api = vi.mocked(backend);
const model = vi.mocked(callStructured);
const good = source({ recipe: recipe() });
const bad = source({ id: "s2", name: "Broken list", url: "https://broken.example/", recipe: recipe() });
const plan = {
  isSolarGoal: true, count: 1, businessTypes: [], districts: ["Warangal"], nearby: [], state: "Telangana", reliable: false, needs: [], wantsCampaign: false, notUsed: null,
  sourceIds: ["s1", "s2", "invented"], sourceNotes: [], searchQueries: [], reasoning: "Both cover it.",
};
const lastUpdate = () => api.updateRun.mock.calls.at(-1)?.[1];
const steps = () => api.addStep.mock.calls.map(([, step]) => `${step.node} ${step.status}: ${step.summary}`);

const picked = (count: number, total: number) => ({ picked: count, audience: { total, classes: { ...noClasses(), chosen: count, needs_review: total - count }, asked: 1, place: "Warangal, Telangana", usedNearby: false } });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.mocked(createFetcher).mockReturnValue(fakeFetcher({ [good.url]: fixture("vendors.html"), [bad.url]: { fail: "http_500" } }));
  api.context.mockResolvedValue({ costUsd: 0, remainingBudget: 100_000, campaignCount: 0, learnings: [], kit: { items: ["Cap"], cost: 954 } });
  api.known.mockResolvedValue({ ready: 0, asked: 1, readyIds: [], place: "Warangal, Telangana" });
  api.pick.mockResolvedValue(picked(1, 3));
  api.updateRun.mockResolvedValue(undefined);
  api.datasets.mockResolvedValue([bad, good]);
  api.saveLead.mockResolvedValue({ businessId: "1", outcome: "created" });
  api.score.mockResolvedValue({ score: null, verdict: "not_enough_evidence" });
  api.leads.mockResolvedValue([lead({ id: "1", rank: 1, needs_review: true })]);
  model.mockResolvedValue(plan);
});

it("finishes the run when one source fails, and saves only the right district", async () => {
  const graph = buildGraph(new MemorySaver());
  await trackRun("run-1", () => runGoal("run-1", "Find solar installers in Warangal", null, async () => graph));
  expect(lastUpdate()).toEqual({ status: "completed" });
  expect(api.saveLead.mock.calls.map(([lead]) => lead.business.name)).toEqual(["M/s Example Surya Solar", "Example Kiran Power Pvt Ltd"]);
  expect(steps()).toContainEqual("scout failed: Could not read Broken list: http_500");
});

it("ends with a helpful message for a goal outside the area", async () => {
  model.mockResolvedValue({ ...plan, isSolarGoal: false, state: "Île-de-France" });
  await trackRun("run-2", () => runGoal("run-2", "find plumbers in Paris", null, async () => buildGraph(new MemorySaver())));
  expect(lastUpdate()).toMatchObject({ status: "failed", error: expect.stringContaining("solar") });
  expect(api.saveLead).not.toHaveBeenCalled();
});

it("continues a failed run from the step that failed", async () => {
  const graph = buildGraph(new MemorySaver());
  // The plan reads the sources first. The second read, in scout, fails.
  api.datasets.mockResolvedValueOnce([bad, good]).mockRejectedValueOnce(new Error("The backend is not reachable"));
  await trackRun("run-3", () => runGoal("run-3", "goal", null, async () => graph));
  expect(lastUpdate()).toMatchObject({ status: "failed", error: "The backend is not reachable" });
  await trackRun("run-3", () => runGoal("run-3", "goal", null, async () => graph));
  expect(lastUpdate()).toEqual({ status: "completed" });
  // The plan was made once; the retry did not pay for it again.
  expect(model).toHaveBeenCalledTimes(1);
});

it("fetches nothing when our own database has enough", async () => {
  api.known.mockResolvedValue({ ready: 1, asked: 1, readyIds: ["1"], place: "Warangal, Telangana" });
  await trackRun("run-4", () => runGoal("run-4", "goal", null, async () => buildGraph(new MemorySaver())));
  expect(lastUpdate()).toEqual({ status: "completed" });
  expect(api.saveLead).not.toHaveBeenCalled();
  expect(model).toHaveBeenCalledTimes(1);
  expect(steps()).toContainEqual("known ok: Our database has all 1 for Warangal, Telangana, so nothing is fetched");
});

it("uses only the chosen lists, and never fetches more", async () => {
  api.known.mockResolvedValue({ ready: 1, asked: 50, readyIds: ["1"], place: "TGREDCO" });
  api.context.mockResolvedValue({ costUsd: 0, remainingBudget: 100_000, campaignCount: 1, learnings: [], kit: { items: [], cost: 0 } });
  model.mockResolvedValue({ ...plan, isSolarGoal: false, count: null, districts: [], state: null });
  await trackRun("run-5", () => runGoal("run-5", "Invite these", "TGREDCO", async () => buildGraph(new MemorySaver())));
  expect(lastUpdate()).toEqual({ status: "completed" });
  expect(api.saveLead).not.toHaveBeenCalled();
  expect(steps()).toContainEqual("campaign skipped: This goal has a campaign already");
});

it("goes on when nothing new is found, and ends with the numbers when nobody is ready", async () => {
  api.datasets.mockResolvedValue([]);
  api.pick.mockResolvedValue(picked(0, 4));
  await trackRun("run-6", () => runGoal("run-6", "goal", null, async () => buildGraph(new MemorySaver())));
  expect(steps()).toContainEqual("scout ok: No new company was found, so this goes on with what we have");
  expect(lastUpdate()).toMatchObject({ status: "failed", error: "None of the 4 companies of Warangal, Telangana is ready for this goal. Needs review: 4." });
});

it("writes a campaign later for a goal that only asked for companies, without planning again", async () => {
  const load = async () => graph;
  const graph = buildGraph(new MemorySaver());
  await trackRun("run-7", () => runGoal("run-7", "goal", null, load));
  expect(steps().some((step) => step.startsWith("campaign"))).toBe(false);
  await expect(wantCampaign("unknown", load)).rejects.toThrow("start it again");
  const text = (angle: string) => ({ angle, subject: `About ${angle}`, body: `We are building a network of solar engineers. ${angle} is one reason to be in it. ${"Members help each other with questions from their daily work on roofs. ".repeat(6)}`.trim() });
  model.mockReset()
    .mockResolvedValueOnce({ segments: [{ name: "All", reason: "r", companies: [1], extras: [], offerReason: "o" }], learningUsed: null })
    .mockResolvedValueOnce(text("Training")).mockResolvedValueOnce(text("Members")).mockResolvedValueOnce(text("The kit"));
  api.saveCampaign.mockResolvedValue({ ids: ["c1"] });
  await trackRun("run-7", async () => runGoal("run-7", await wantCampaign("run-7", load), null, load));
  expect(lastUpdate()).toEqual({ status: "completed" });
  // One question for the segments, and one for each email.
  expect(model).toHaveBeenCalledTimes(4);
  expect(api.saveCampaign).toHaveBeenCalledWith("run-7", [expect.objectContaining({ segmentName: "All", businessIds: ["1"], versions: [text("Training"), text("Members"), text("The kit")] })]);
});
