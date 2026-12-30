import { expect, it } from "vitest";
import { joinMetadata } from "../../src";

it("puts one fact on each line and leaves out repeats", () =>
  expect(joinMetadata("Capacity: 50 kW\nClass: A", null, " class:  a \n\nValid till: 2027"))
    .toBe("Capacity: 50 kW\nClass: A\nValid till: 2027"));

it("never keeps Aadhaar, PAN or bank details", () => {
  for (const line of ["PAN No: x", "Aadhar: x", "Aadhaar number: x", "Bank name: SBI", "Account No: 12", "IFSC: x",
    "Tax ID: ABCDE1234F", "Code: SBIN0001234", "ID: 2345 6789 0123"]) {
    expect(joinMetadata(line), line).toBe("");
  }
});

it("keeps ordinary numbers and words that look similar", () => {
  for (const line of ["GSTIN as listed: 36ABCDE1234F1Z5", "Other phone: 919876543210", "Other phone: 9876543210",
    "Udyam: UDYAM-TS-12-0012345", "Pan India: Yes", "Company: Panel World"]) {
    expect(joinMetadata(line), line).toBe(line);
  }
});

it("stops at a whole line when the text is too long", () => {
  const joined = joinMetadata(Array.from({ length: 5000 }, (_, i) => `Fact ${i}: value`).join("\n"));
  expect(joined.length).toBeLessThanOrEqual(20_000);
  expect(joined.endsWith(": value")).toBe(true);
});
