import { MemorySaver } from "@langchain/langgraph";
import { beforeEach, expect, it, vi } from "vitest";
import { backend } from "../../../src/core/backendClient/backendClient";
import { withProgress } from "../../../src/core/progress/progress";
import { saveFromMap } from "../../../src/map/saveFromMap/saveFromMap";
import { openMap } from "../../../src/tools/overture/openMap/openMap";
import { completeLeads } from "../../../src/websites/completeLeads/completeLeads";
import { fakeFetcher, mapPlace } from "../../helpers/helpers";

vi.mock("../../../src/core/backendClient/backendClient", () => ({ backend: { saveLead: vi.fn(), addStep: vi.fn() } }));
vi.mock("../../../src/tools/overture/mapFile/mapFile", () => ({ mapFile: vi.fn(async () => "file") }));
vi.mock("../../../src/tools/overture/openMap/openMap", () => ({ openMap: vi.fn() }));
vi.mock("../../../src/websites/completeLeads/completeLeads", () => ({ completeLeads: vi.fn(async () => []) }));
const save = vi.mocked(backend.saveLead);
const names = () => save.mock.calls.map(([{ business }]) => business.name);
let saver = new MemorySaver();
const start = (placeIds: string[]) => withProgress("map:r", (progress) =>
  saveFromMap("r", { state: "Maharashtra", district: "Pune", pincode: null, placeIds }, fakeFetcher({}), progress), async () => saver);

beforeEach(() => {
  vi.clearAllMocks();
  saver = new MemorySaver();
  vi.mocked(openMap).mockResolvedValue({ find: vi.fn(), close: vi.fn(), solar: async () =>
    ["A", "B", "C"].map((id) => mapPlace({ id, name: `${id} Solar`, postcode: "411001", phones: ["+919000000001"] })) });
  save.mockResolvedValue({ businessId: "1", outcome: "created" });
});

it("saves only the chosen companies, with the details of the map, and completes those that miss something", async () => {
  expect(await start(["A", "C", "not on the map"])).toBeNull();
  expect(names()).toEqual(["A Solar", "C Solar"]);
  expect(save.mock.calls[0]?.[0]).toMatchObject({ dataSourceId: null, business: { district: "Pune", phone: "+919000000001" } });
  expect(completeLeads).toHaveBeenCalledWith("r", expect.anything(), expect.anything(), { onlyMissing: true, before: [] });
});

it("continues after a stop without saving a company twice or reading the map again", async () => {
  vi.mocked(completeLeads).mockRejectedValueOnce(new Error("stopped"));
  await expect(start(["A", "B"])).rejects.toThrow("stopped");
  expect(await start(["A", "B"])).toBeNull();
  expect(names()).toEqual(["A Solar", "B Solar"]);
  expect(openMap).toHaveBeenCalledTimes(1);
});

it("names the step when one company cannot be saved, still completes the others, and tries only that one again", async () => {
  save.mockRejectedValueOnce(new Error("no"));
  expect(await start(["A", "B"])).toBe("Failed at step 2 (Save the companies): 1 company of 2 could not be saved");
  expect(completeLeads).toHaveBeenCalledOnce();
  expect(await start(["A", "B"])).toBeNull();
  expect(names()).toEqual(["A Solar", "B Solar", "A Solar"]);
});

it("fails when none of them is on the map, and keeps nothing, so that a retry looks again", async () => {
  await expect(start(["X"])).rejects.toThrow("Failed at step 1 (Read the list): None of these companies is on the map in this place");
  await expect(start(["X"])).rejects.toThrow("None of these");
  expect(openMap).toHaveBeenCalledTimes(2);
  expect(save).not.toHaveBeenCalled();
});
