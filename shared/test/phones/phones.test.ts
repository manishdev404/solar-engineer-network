import { expect, it } from "vitest";
import { phonesIn } from "../../src/index";

it("finds every number in a cell, however it is written", () => {
  expect(phonesIn("040-23405670, 8886002232")).toEqual(["4023405670", "8886002232"]);
  expect(phonesIn("+91 90000 00001 / 09000000002 or 9000000001")).toEqual(["9000000001", "9000000002"]);
  expect(phonesIn("9000000001 9000000002")).toEqual(["9000000001", "9000000002"]);
  expect(phonesIn("not given, 12345")).toEqual([]);
  expect(phonesIn(null)).toEqual([]);
});
