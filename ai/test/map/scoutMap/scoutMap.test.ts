import { planSchema } from "@testabc/shared";
import { beforeEach, expect, it, vi } from "vitest";
import { backend } from "../../../src/core/backendClient/backendClient";
import { scoutMap } from "../../../src/map/scoutMap/scoutMap";
import { openMap } from "../../../src/tools/overture/openMap/openMap";
import { mapPlace } from "../../helpers/helpers";

vi.mock("../../../src/core/model/model", () => ({ callStructured: vi.fn(), CostLimitError: class extends Error {} }));
vi.mock("../../../src/core/backendClient/backendClient", () => ({ backend: { saveLead: vi.fn() } }));
vi.mock("../../../src/tools/overture/openMap/openMap", () => ({ openMap: vi.fn() }));
const save = vi.mocked(backend.saveLead);
const plan = { ...planSchema.parse({ count: 20, businessTypes: [], districts: ["Warangal", "Hanamkonda"], state: "Telangana", sourceIds: [], searchQueries: [], reasoning: "" }), state: "Telangana" as const };

const places = [
  mapPlace({ name: "Phone Solar", phones: ["+919000000001"], locality: "Warangal" }),
  mapPlace({ name: "Full Solar", phones: ["+919000000002"], emails: ["a@full.in"], websites: ["https://full.in"], locality: "Warangal" }),
  mapPlace({ name: "Silent Solar", locality: "Warangal" }),
  mapPlace({ name: "City Solar", phones: ["+919000000003"], locality: "Hyderabad", postcode: "500038" }),
];
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(openMap).mockResolvedValue({ find: vi.fn(), close: vi.fn(), solar: async () => places });
  save.mockResolvedValue({ businessId: "1", outcome: "created" });
});

it("saves the solar companies of the districts, the ones with the most contacts first, without a contract", async () => {
  await scoutMap(plan, "r", vi.fn(async () => {}), 20);
  expect(save.mock.calls.map(([{ business, dataSourceId }]) => [business.name, business.district, business.state, dataSourceId])).toEqual([
    ["Full Solar", "Warangal", "Telangana", null], ["Phone Solar", "Warangal", "Telangana", null]]);
});

it("stops when the goal has enough", async () => {
  await scoutMap(plan, "r", vi.fn(async () => {}), 1);
  expect(save).toHaveBeenCalledTimes(1);
});

it("does not count a company that we know already, so that new ones are still found", async () => {
  save.mockResolvedValueOnce({ businessId: "1", outcome: "merged" });
  expect(await scoutMap(plan, "r", vi.fn(async () => {}), 1)).toBe(1);
  expect(save).toHaveBeenCalledTimes(2);
});

it("takes the whole state without a district, and the named district before its neighbours", async () => {
  const names = () => save.mock.calls.map(([{ business }]) => business.name);
  await scoutMap({ ...plan, districts: [] }, "r", vi.fn(async () => {}), 20);
  expect(names()).toContain("City Solar");
  save.mockClear();
  await scoutMap({ ...plan, districts: ["Hyderabad"], nearby: ["Warangal"] }, "r", vi.fn(async () => {}), 20);
  expect(names()).toEqual(["City Solar", "Full Solar", "Phone Solar"]);
});
