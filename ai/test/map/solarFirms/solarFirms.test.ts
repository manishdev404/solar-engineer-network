import { expect, it } from "vitest";
import { isSolarFirm, solarFirms } from "../../../src/map/solarFirms/solarFirms";
import { mapPlace } from "../../helpers/helpers";

it("knows a solar company from a school or a battery shop", () => {
  expect(isSolarFirm(mapPlace({ name: "Griinergy", category: "solar_installation" }))).toBe(true);
  // The map calls this one an event planner. Its name is better proof.
  expect(isSolarFirm(mapPlace({ name: "Sirius Solar Energy Systems", category: "party_and_event_planning" }))).toBe(true);
  expect(isSolarFirm(mapPlace({ name: "Solar High School", category: "high_school" }))).toBe(false);
  expect(isSolarFirm(mapPlace({ name: "Institute of Solar Power Technologies" }))).toBe(false);
  expect(isSolarFirm(mapPlace({ name: "Exide Battery Shop", category: "solar_installation" }))).toBe(false);
});

const found = (over: Parameters<typeof mapPlace>[0]) => solarFirms([mapPlace(over)], "Maharashtra", ["Pune"]).map(({ record }) => [record.district, record.state, record.pincode]);

it("finds a company of the district by its PIN code, or without one by its address or town", () => {
  expect(found({ postcode: "411001" })).toEqual([["Pune", "Maharashtra", "411001"]]);
  expect(found({ address: "Main Road, Pune" })).toEqual([["Pune", "Maharashtra", null]]);
  expect(found({ locality: "Pune" })).toEqual([["Pune", "Maharashtra", null]]);
});

it("leaves out other districts, other states, and a place that nothing proves", () => {
  expect(found({ postcode: "440001" })).toEqual([]);
  // The file is a box around the state. This one is in Telangana, on a road with the name of the district.
  expect(found({ postcode: "500038", address: "Pune Road" })).toEqual([]);
  expect(found({ address: "Shop 4, Main Road" })).toEqual([]);
});

it("shows a company whose PIN code covers two districts, and does not guess the district", () => {
  expect(found({ postcode: "410501", locality: "Khed" })).toEqual([[null, "Maharashtra", "410501"]]);
});
