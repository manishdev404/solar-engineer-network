import { expect, it } from "vitest";
import {
  normalizeEmail, normalizeGstin, normalizeName, normalizePhone, normalizePincode, normalizePlace, normalizeWebsite,
} from "../../../src/modules/leads/normalize/normalize";

it.each([
  ["M/s. Sun Power Pvt. Ltd.", "sun power"],
  ["SUN-POWER Private Limited", "sun power"],
  ["S.R. Solar LLP", "sr solar"],
  ["Kapil Power and Infra Pvt.Ltd.", "kapil power and infra"],
  ["సూర్య సోలార్", "సూర్య సోలార్"],
  ["Limited", "limited"],
])("name %s", (input, output) => expect(normalizeName(input)).toBe(output));

it.each([
  ["+91 98765 43210", "9876543210"],
  ["098765-43210", "9876543210"],
  ["12345 / 9876543210", "9876543210"],
  ["9198765432", "9198765432"],
  ["98765", null],
  ["040-40033983, 9642616282", "9642616282"],
  ["040-40033983", "4040033983"],
  ["7386921138 7013393776", "7386921138"],
  [null, null],
])("phone %s", (input, output) => expect(normalizePhone(input)).toBe(output));

it("rejects invalid values instead of repairing them", () => {
  expect(normalizeGstin("36abcde1234f1z5")).toBe("36ABCDE1234F1Z5");
  expect(normalizeGstin("36ABCDE1234")).toBeNull();
  expect(normalizePincode("506 001")).toBe("506001");
  expect(normalizePincode("50600")).toBeNull();
  expect(normalizeWebsite("sunpower.in")).toBe("https://sunpower.in/");
  expect(normalizeWebsite("not available")).toBeNull();
  expect(normalizePlace("  WARANGAL ")).toBe("Warangal");
});

it("email takes the first valid one of two", () => {
  expect(normalizeEmail("Info@surya.in vpr@surya.in")).toBe("info@surya.in");
  expect(normalizeEmail("not an email")).toBeNull();
});
