import { failedAt } from "@testabc/shared";
import { beforeEach, expect, it, vi } from "vitest";
import { backend } from "../../../src/core/backendClient/backendClient";
import type { Lead } from "../../../src/core/lead/lead";
import { memoryProgress } from "../../../src/core/progress/progress";
import { openMap } from "../../../src/tools/overture/openMap/openMap";
import { completeLeads } from "../../../src/websites/completeLeads/completeLeads";
import { fakeFetcher, lead, mapPlace } from "../../helpers/helpers";

vi.mock("../../../src/core/model/model", () => ({ callStructured: vi.fn(), searchReady: () => false, CostLimitError: class extends Error {}, TruncatedError: class extends Error {} }));
vi.mock("../../../src/core/backendClient/backendClient", () => ({ backend: { leads: vi.fn(), addDetails: vi.fn(), addStep: vi.fn(), saveChecks: vi.fn(), score: vi.fn() } }));
vi.mock("../../../src/tools/places/places", () => ({ placesReady: () => false, searchPlaces: vi.fn() }));
vi.mock("../../../src/tools/overture/openMap/openMap", () => ({ openMap: vi.fn() }));
const api = vi.mocked(backend);
const find = vi.fn();
let companies: Lead[] = [];
let events: string[] = [];
const run = (progress = memoryProgress()) => completeLeads("r", fakeFetcher({}), progress).then(failedAt);
const scored = () => api.score.mock.calls.map(([id]) => id).sort();

beforeEach(() => {
  vi.resetAllMocks();
  events = [];
  companies = ["1", "2", "3"].map((id) => lead({ id, name: `Example ${id}`, state: "Maharashtra" }));
  api.leads.mockImplementation(async (_run, only) => companies.filter((one) => !only || one.id === only));
  api.addDetails.mockImplementation(async (id) => ({ businessId: id }));
  api.score.mockImplementation(async (id) => { events.push(`scored ${id}`); return { score: null, verdict: "not_enough_evidence" }; });
  find.mockResolvedValue(null);
  vi.mocked(openMap).mockResolvedValue({ find, close: vi.fn(), solar: vi.fn() });
});

it("scores the first company while the map still looks for the last one", async () => {
  let release = () => {};
  const waiting = new Promise<void>((done) => { release = done; });
  find.mockImplementation(async ({ name }) => {
    if (name === "Example 3") { await waiting; events.push("map found 3"); }
    return null;
  });
  api.score.mockImplementation(async (id) => {
    events.push(`scored ${id}`);
    if (events.length === 2) release();
    return { score: null, verdict: "not_enough_evidence" };
  });
  expect(await run()).toBe("");
  expect(events.slice(2)).toEqual(["map found 3", "scored 3"]);
  expect(scored()).toEqual(["1", "2", "3"]);
});

it("checks a company with the details that the map has just added", async () => {
  find.mockImplementation(async ({ name }) => (name === "Example 1" ? { place: mapPlace({ phones: ["+919000000001"] }), because: "x" } : null));
  api.addDetails.mockImplementation(async (id) => {
    companies = companies.map((one) => (one.id === id ? { ...one, phone: "9000000001", business_sources: [
      ...["https://a.example/", "https://b.example/"].map((source_url) => ({ source_url, extracted: { phone: "9000000001", district: null, pincode: null }, data_sources: null }))] } : one));
    return { businessId: id };
  });
  await run();
  const checks = api.saveChecks.mock.calls.find(([id]) => id === "1")?.[1];
  expect(checks?.find((check) => check.checkName === "reachable")?.result).toBe("pass");
});

it("goes on with the company that is left when the map shows that two are the same one", async () => {
  find.mockImplementation(async ({ name }) => (name === "Example 1" ? { place: mapPlace(), because: "x" } : null));
  api.addDetails.mockImplementation(async () => {
    companies = companies.filter((one) => one.id !== "1");
    return { businessId: "2" };
  });
  expect(await run()).toBe("");
  expect(new Set(scored())).toEqual(new Set(["2", "3"]));
  // It arrives twice, and is not checked again when nothing has changed.
  expect(scored()).toHaveLength(2);
});

it("does not wait for the map when it cannot be used, and says what is left", async () => {
  vi.mocked(openMap).mockRejectedValue(new Error("no internet"));
  expect(await run()).toBe("Failed at step 3 (Look on the map): 3 companies could not be looked up on the map. The map of Maharashtra could not be used: no internet");
  expect(scored()).toEqual(["1", "2", "3"]);
});

it("stops all steps when one breaks, names that step, and does not count a stopped step as done", async () => {
  api.addStep.mockImplementation(async (_run, step) => { if (step.node === "analyst") throw new Error("broke"); });
  find.mockImplementation(async ({ name }) => { if (name !== "Example 1") await new Promise((done) => setTimeout(done, 30)); return null; });
  companies = Array.from({ length: 30 }, (_, i) => lead({ id: String(i + 1), name: `Example ${i + 1}`, state: "Maharashtra" }));
  const progress = memoryProgress();
  await expect(run(progress)).rejects.toThrow("Failed at step 5 (Check and score): broke");
  expect(find.mock.calls.length).toBeLessThan(30);
  expect([3, 4, 5].map((step) => progress.recall(`done:${step}`))).toEqual([undefined, undefined, undefined]);
  // The next start does the rest, and looks up nobody twice.
  api.addStep.mockReset();
  const before = find.mock.calls.length;
  expect(await run(progress)).toBe("");
  expect(before + find.mock.calls.length - before).toBe(30);
  expect(new Set(scored()).size).toBe(30);
});
