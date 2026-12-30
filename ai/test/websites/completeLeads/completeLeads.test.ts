import { MemorySaver } from "@langchain/langgraph";
import { failedAt } from "@testabc/shared";
import { expect, it, vi } from "vitest";
import { backend } from "../../../src/core/backendClient/backendClient";
import type { Lead } from "../../../src/core/lead/lead";
import { withProgress } from "../../../src/core/progress/progress";
import { completeFromMap } from "../../../src/map/completeFromMap/completeFromMap";
import { completeLeads } from "../../../src/websites/completeLeads/completeLeads";
import { fakeFetcher } from "../../helpers/helpers";

vi.mock("../../../src/core/model/model", () => ({ callStructured: vi.fn(), searchReady: () => false, CostLimitError: class extends Error {}, TruncatedError: class extends Error {} }));
vi.mock("../../../src/core/backendClient/backendClient", () => ({ backend: { leads: vi.fn(), addDetails: vi.fn(), addStep: vi.fn(), saveChecks: vi.fn(), score: vi.fn() } }));
vi.mock("../../../src/map/completeFromMap/completeFromMap", () => ({ completeFromMap: vi.fn(async () => null) }));
vi.mock("../../../src/tools/places/places", () => ({ placesReady: () => false, searchPlaces: vi.fn() }));
const api = vi.mocked(backend);
const lead = (id: string): Lead => ({
  id, name: `Example ${id}`, rank: null, kind: "unknown", phone: null, address: null, pincode: null, gstin: null, email: null, website: null, district: "Pune", state: "Maharashtra",
  services: [], needs_review: false, opted_out_at: null, closed_as: null, contracts: [], latest_verdict: null, google_place_id: null, business_sources: [],
});

// Two at once in each step, or all of them would be finished before the service is killed.
vi.stubEnv("COMPANIES_AT_ONCE", "2");

it("continues with the companies that were not checked yet", async () => {
  const saver = new MemorySaver();
  const start = () => withProgress("run", async (progress) => failedAt(await completeLeads("r", fakeFetcher({}), progress)) || null, async () => saver);
  api.leads.mockResolvedValue(["1", "2", "3", "4", "5", "6", "7", "8"].map(lead));
  let checked = 0;
  api.score.mockImplementation(async () => {
    checked++;
    return { score: null, verdict: "not_enough_evidence" };
  });
  // The service is killed after some of them.
  api.addStep.mockImplementation(async (_run, step) => {
    if (step.node === "analyst" && checked >= 5) throw new Error("stopped");
  });
  await expect(start()).rejects.toThrow("stopped");
  const done = new Set(api.score.mock.calls.map(([id]) => id));
  expect(done.size).toBeLessThan(8);

  api.addStep.mockReset();
  api.score.mockClear();
  expect(await start()).toBeNull();
  // The map is not used again. Nobody is left out, and those that were finished are not checked twice.
  expect(completeFromMap).toHaveBeenCalledTimes(1);
  const again = api.score.mock.calls.map(([id]) => id);
  expect(new Set([...done, ...again]).size).toBe(8);
  expect(again.length).toBeLessThan(8);
});
