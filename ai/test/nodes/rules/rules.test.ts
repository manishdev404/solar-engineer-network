import { matchDistrict } from "@testabc/shared";
import { describe, expect, it } from "vitest";
import type { Lead } from "../../../src/core/lead/lead";
import { activityFromContracts, addressFromSources, checkReachable, judgeActivity, officialList } from "../../../src/nodes/analyst/analystNode";
import { sameName } from "../../../src/core/sameName/sameName";
import { goalOverLimit } from "../../../src/nodes/campaign/campaignNode";
import { signalFor } from "@testabc/shared";
import { business } from "../../helpers/helpers";

it("finds a goal that promises more than Rs 1,000 each", () => {
  expect(goalOverLimit("Give every engineer Rs 5,000")).toBe(5000);
  expect(goalOverLimit("offer 2000 rupees per engineer")).toBe(2000);
  expect(goalOverLimit("Give each engineer Rs. 900")).toBeNull();
  expect(goalOverLimit("Find 20 installers, total Rs 40,000")).toBeNull();
});

it("matches a district by whole words only", () => {
  expect(matchDistrict(business({ district: "WARANGAL (U)" }), ["Warangal"])).toBe("Warangal");
  expect(matchDistrict(business({ address: "Main Rd, Warangal-506001" }), ["Warangal"])).toBe("Warangal");
  expect(matchDistrict(business({ district: "Hyderabad", address: "Warangal Highway" }), ["Warangal"])).toBeNull();
  expect(matchDistrict(business({}), ["Warangal"])).toBeNull();
});

const from = (n: number, extracted: Partial<Lead["business_sources"][0]["extracted"]>, official = false) => ({
  source_url: `https://s${n}.example`, extracted: { phone: null, district: null, pincode: null, ...extracted },
  data_sources: { name: "List", is_official: official },
});
const lead = (...sources: Lead["business_sources"]): Lead => ({
  id: "1", name: "A", rank: null, kind: "unknown", phone: null, address: null, pincode: null, gstin: null, email: null, website: null, district: null, state: null, services: [], needs_review: false,
  opted_out_at: null, closed_as: null, contracts: [], latest_verdict: null, google_place_id: null, business_sources: sources,
});

describe("checks", () => {
  it("passes official_list only for an official source", () => {
    expect(officialList(lead(from(1, {}, true))).result).toBe("pass");
    expect(officialList(lead(from(1, {}))).result).toBe("unknown");
  });
  it("compares addresses across sources", () => {
    expect(addressFromSources(lead(from(1, { pincode: "506001" }), from(2, { pincode: "506 001" })))?.result).toBe("pass");
    expect(addressFromSources(lead(from(1, { pincode: "506001" }), from(2, { pincode: "411045" })))?.result).toBe("fail");
    expect(addressFromSources(lead(from(1, { pincode: "506001" })))).toBeNull();
    // Two offices in one district agree on the district, also when a list gives only the PIN code.
    expect(addressFromSources(lead(from(1, { pincode: "500001" }), from(2, { pincode: "500038", district: "Hyderabad" })))?.detail).toContain("agree on the district");
    expect(addressFromSources(lead(from(1, { district: "Pune" }), from(2, {})))).toBeNull();
  });
  it("counts only a recent official contract as proof of activity", () => {
    const today = new Date("2026-12-29");
    const contract = (given_on: string | null, is_official = true) => ({ source_url: "https://list.example/", given_on, data_sources: { name: "TGREDCO", is_official } });
    const check = (...contracts: Lead["contracts"]) => activityFromContracts({ ...lead(), contracts }, today);
    expect(check(contract("2023-05-01"), contract("2025-06-01"), contract("2025-03-12"))).toMatchObject({ result: "pass", detail: "Got a government contract on 2025-06-01 (TGREDCO)" });
    expect(check(contract("2023-05-01"), contract(null), contract("2025-06-01", false), contract("2027-01-01"))).toBeNull();
  });
  it("uses a shared phone when the website does not open, and never calls that a fail", () => {
    const site = { problem: "The website could not be opened (timeout)" };
    expect(checkReachable(lead(from(1, { phone: "+91 9000000001" }), from(2, { phone: "09000000001" })), site).result).toBe("pass");
    // The number that both know is the second in one list and the first in the other.
    expect(checkReachable(lead(from(1, { phone: "9000000001, 9000000002" }), from(2, { phone: "+919000000002, 040-23405670" })), site).result).toBe("pass");
    expect(checkReachable(lead(from(1, { phone: "9000000001" }), from(2, { phone: "9000000003" })), site).result).toBe("unknown");
    expect(checkReachable(lead(from(1, {})), site)).toMatchObject({ result: "unknown", sourceUrl: null });
  });
  it("accepts activity only with a real, dated and recent quote", () => {
    const site = { url: "https://a.example", text: "Completed 50 kW plant on 12 March 2026 in Warangal. Won an award in 2015." };
    const judge = (quote: string | null, date: string | null) => judgeActivity({ quote, date }, site, new Date("2026-12-01")).result;
    expect(judge("Completed 50 kW plant on 12 March 2026", "2026-03-12")).toBe("pass");
    expect(judge("Completed 90 kW plant on 12 March 2026", "2026-03-12")).toBe("unknown");
    expect(judge("Completed 50 kW plant", "2026-03-12")).toBe("unknown");
    expect(judge("Won an award in 2015", "2015-01-01")).toBe("unknown");
    expect(judge(null, null)).toBe("unknown");
  });
  it("ignores common words when comparing names", () => {
    expect(sameName("Surya Kiran Solar Pvt Ltd", "Surya Kiran Energy")).toBe(true);
    expect(sameName("Solar Power Systems", "Solar Energy Solutions")).toBe(false);
  });
});

it("labels a small sample", () => expect([signalFor(29), signalFor(30)]).toEqual(["early signal, small sample", "based on 30 or more people"]));
