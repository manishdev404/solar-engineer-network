import { mapPlaceUrl } from "@testabc/shared";
import { beforeEach, expect, it, vi } from "vitest";
import { backend } from "../../../src/core/backendClient/backendClient";
import { completeFromMap } from "../../../src/map/completeFromMap/completeFromMap";
import { openMap } from "../../../src/tools/overture/openMap/openMap";
import { lead, mapPlace } from "../../helpers/helpers";

vi.mock("../../../src/core/backendClient/backendClient", () => ({ backend: { leads: vi.fn(), addDetails: vi.fn(), addStep: vi.fn() } }));
vi.mock("../../../src/tools/overture/openMap/openMap", () => ({ openMap: vi.fn() }));
const api = vi.mocked(backend);
const find = vi.fn();
const close = vi.fn();
const summaries = () => api.addStep.mock.calls.map(([, step]) => step.summary).join("\n");
const place = mapPlace({ name: "Surya", phones: ["+919000000001"] });

beforeEach(() => {
  vi.resetAllMocks();
  api.addDetails.mockImplementation(async (id) => ({ businessId: id }));
  vi.mocked(openMap).mockResolvedValue({ find, close, solar: vi.fn() });
});

it("adds the map details, once for each company, and says how many have no map", async () => {
  const seen = { source_url: mapPlaceUrl("x", 1, 2), extracted: { phone: null, district: null, pincode: null }, data_sources: null };
  api.leads.mockResolvedValue([
    lead({ id: "1", state: "Telangana" }), lead({ id: "2", state: "Telangana" }), lead({ id: "seen", state: "Telangana", business_sources: [seen] }), lead({ id: "far", state: "Gujarat" }),
  ]);
  find.mockResolvedValueOnce({ place, because: "the same phone number" }).mockResolvedValueOnce(null);
  await completeFromMap("r");
  expect(openMap).toHaveBeenCalledTimes(1);
  expect(api.addDetails.mock.calls.map(([id, { business }]) => [id, business.phone])).toEqual([["1", "+919000000001"]]);
  expect(summaries()).toContain("Found 1 of 3 companies on the map. 1 are in a state that we have no map of");
  expect(close).toHaveBeenCalledTimes(1);
});

it("goes on when the map or one company cannot be read, and says how many are left", async () => {
  api.leads.mockResolvedValue([lead({ id: "1", state: "Telangana" }), lead({ id: "2", state: "Telangana" })]);
  find.mockRejectedValueOnce(new Error("odd")).mockResolvedValueOnce({ place, because: "x" });
  expect(await completeFromMap("r")).toBe("1 company could not be looked up on the map");
  expect(api.addDetails).toHaveBeenCalledTimes(1);
  vi.mocked(openMap).mockRejectedValue(new Error("no internet"));
  expect(await completeFromMap("r")).toContain("2 companies could not be looked up on the map. The map of Telangana could not be used: no internet");
  expect(summaries()).toContain("The map of Telangana could not be used");
});

it("starts with the state that has the most companies", async () => {
  api.leads.mockResolvedValue([lead({ id: "1", state: "Maharashtra" }), lead({ id: "2", state: "Telangana" }), lead({ id: "3", state: "Telangana" })]);
  find.mockResolvedValue(null);
  await completeFromMap("r");
  expect(vi.mocked(openMap).mock.calls.map(([state]) => state)).toEqual(["Telangana", "Maharashtra"]);
});
