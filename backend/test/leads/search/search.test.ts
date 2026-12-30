import { expect, it } from "vitest";
import { digitsOf, plainText, searchClause } from "../../../src/modules/leads/search/search";

it("looks for a phone number however it is typed, and for text in every field", () => {
  expect(searchClause("+91 98765-43210")).toContain('phone.ilike."%9876543210%"');
  expect(searchClause("36ABCDE1234F1Z5")).toContain('gstin.ilike."%36ABCDE1234F1Z5%"');
  expect(searchClause("36ABCDE1234F1Z5")).not.toContain("phone");
});

it("keeps characters that would change the filter out of it", () => {
  expect(searchClause('surya",is_test.eq.true),or(name.eq."x')).toContain('name.ilike."%surya is_test.eq.true or name.eq. x%"');
  expect(searchClause(' ",()% ')).toBeNull();
});

it("cleans the phone and address filters in the same way", () => {
  expect(digitsOf("+91 98765-43210")).toBe("9876543210");
  expect(digitsOf("+91 98765")).toBe("98765");
  expect(digitsOf("abc")).toBe("");
  expect(plainText("Road No. 5, (Ameerpet)%")).toBe("Road No. 5 Ameerpet");
});
