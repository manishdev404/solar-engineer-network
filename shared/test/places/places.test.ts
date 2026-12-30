import { describe, expect, it } from "vitest";
import { applyFilter, fillPlace, pinIsElsewhere, datasetFilterSchema, DISTRICT_ALIASES, DISTRICTS, findPincode, matchDistrict } from "../../src";

const place = { address: null, district: null, state: null, pincode: null };
const pune = { state: "Maharashtra", district: "Pune", pincode: null } as const;

it("has no repeated district, and every alias belongs to a real one", () => {
  const all = Object.values(DISTRICTS).flat();
  expect(new Set(all).size).toBe(all.length);
  expect(DISTRICTS.Maharashtra).toHaveLength(36);
  expect(Object.keys(DISTRICT_ALIASES).filter((name) => !all.includes(name))).toEqual([]);
});

it("knows the old names of a district", () => {
  expect(matchDistrict({ ...place, district: "AURANGABAD" }, ["Chhatrapati Sambhajinagar"])).toBe("Chhatrapati Sambhajinagar");
  expect(matchDistrict({ ...place, address: "MIDC, Ahmednagar-414001" }, ["Ahilyanagar"])).toBe("Ahilyanagar");
});

it("knows the India Post spellings", () => {
  expect(matchDistrict({ ...place, district: "SPSR NELLORE" }, ["Sri Potti Sriramulu Nellore"])).toBe("Sri Potti Sriramulu Nellore");
  expect(matchDistrict({ ...place, district: "VISAKHAPATANAM" }, ["Visakhapatnam"])).toBe("Visakhapatnam");
});

it("takes a pincode from the address only when there is exactly one", () => {
  expect(findPincode({ ...place, address: "Shivaji Nagar, Pune 411 005, Ph 9000000001" })).toBe("411005");
  expect(findPincode({ ...place, address: "Pune 411005 / 411006" })).toBeNull();
});

describe("applyFilter", () => {
  it("keeps the chosen district and fills in what it proved", () =>
    expect(applyFilter({ ...place, address: "Baner, Pune 411045" }, pune)).toEqual({
      keep: { address: "Baner, Pune 411045", district: "Pune", state: "Maharashtra", pincode: "411045" } }));
  it.each([
    [{ state: "Gujarat", district: "Pune" }, "other state"], [{ district: "Nashik" }, "other district"], [{}, "no district given"],
  ])("leaves out %j", (over, why) => expect(applyFilter({ ...place, ...over }, pune)).toEqual({ keep: null, why }));
  it("filters by pincode", () => {
    const filter = { ...pune, pincode: "411045" };
    expect(applyFilter({ ...place, district: "Pune", pincode: "411001" }, filter)).toEqual({ keep: null, why: "other pincode" });
    expect(applyFilter({ ...place, district: "Pune" }, filter)).toEqual({ keep: null, why: "no pincode given" });
    expect(applyFilter({ ...place, state: "MH", district: "Pune", pincode: "411 045" }, filter).keep).toMatchObject({ pincode: "411045" });
  });
  it("keeps the whole state when no district is chosen", () =>
    expect(applyFilter({ ...place, district: "Nashik" }, { ...pune, district: null }).keep).toMatchObject({ district: "Nashik" }));
});

it("refuses a district from another state and a bad pincode", () => {
  expect(datasetFilterSchema.safeParse({ ...pune, district: "Warangal" }).success).toBe(false);
  expect(datasetFilterSchema.safeParse({ ...pune, pincode: "4110" }).success).toBe(false);
});

it("does not give a firm the state of the list when its PIN code is elsewhere", () => {
  expect(pinIsElsewhere("400058", "Telangana")).toBe(true);
  expect(pinIsElsewhere("500038", "Telangana")).toBe(false);
  expect(pinIsElsewhere(null, "Telangana")).toBe(false);
});

it("fills the district only when the address names exactly one", () => {
  const at = (address: string) => fillPlace({ address, district: null, state: "Telangana", pincode: null });
  expect(at("Ameerpet, Hyderabad - 500 038")).toMatchObject({ district: "Hyderabad", pincode: "500038" });
  expect(at("Manikonda, Hyderabad, Rangareddy").district).toBeNull();
});
