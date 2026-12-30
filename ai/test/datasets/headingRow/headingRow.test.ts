import { expect, it } from "vitest";
import { isHeadingRow } from "../../../src/datasets/headingRow/headingRow";

it("sees a row that only repeats the headings", () => {
  expect(isHeadingRow({ name: "Name of the company", address: "Address", district: "District", phone: null })).toBe(true);
  expect(isHeadingRow({ name: "Vendor Name", phone: "Contact No.", email: "E-mail ID" })).toBe(true);
});
it("never drops a real firm", () => {
  expect(isHeadingRow({ name: "The Solar Company", address: "Address not given, Khammam" })).toBe(false);
  expect(isHeadingRow({ name: "The Solar Company" })).toBe(false);
  expect(isHeadingRow({ name: "Contact Energy Firm", phone: "9876543210", district: "Khammam" })).toBe(false);
});
