import { expect, it } from "vitest";
import { contractFromLines, verifyContract } from "../../../src/datasets/contractFields/contractFields";

const none = { number: null, work: null, authority: null, value: null, date: null };

it("keeps only what is in the entry, and the work and authority that stand above the list", () => {
  const page = "Works awarded by TGREDCO: rooftop plants\n1 Surya Solar WO/2025/17 Rs 12,00,000 12.03.2025\n2 Tejas WO/2025/18";
  const own = "1 Surya Solar WO/2025/17 Rs 12,00,000 12.03.2025";
  expect(verifyContract({ number: "WO/2025/17", work: "rooftop plants", authority: "TGREDCO", value: "Rs 12,00,000", date: "12.03.2025" }, own, page))
    .toEqual({ number: "WO/2025/17", work: "rooftop plants", authority: "TGREDCO", value: "Rs 12,00,000", date: "12.03.2025" });
  // The number of a neighbour, an invented date, and a serial number.
  expect(verifyContract({ ...none, number: "WO/2025/18", date: "01.01.2026" }, own, page)).toBeNull();
  expect(verifyContract({ ...none, number: "1" }, own, page)).toBeNull();
  expect(verifyContract(null, own, page)).toBeNull();
});

it("reads the contract of a clean table from its headings, and never takes an end date", () => {
  expect(contractFromLines("Work Order No: WO-17\nValid upto date: 31/03/2027\nWork order date: 12/03/2025\nName of the work: 50 kW\nContract value: 12 lakh\nIssued by: TGSPDCL"))
    .toEqual({ number: "WO-17", date: "12/03/2025", work: "50 kW", value: "12 lakh", authority: "TGSPDCL" });
  expect(contractFromLines("Contact person: Asha\nClass: A")).toBeNull();
  expect(contractFromLines(null)).toBeNull();
});
