import { expect, it } from "vitest";
import { guessWebsites } from "../../../src/websites/guessWebsites/guessWebsites";

it("makes addresses from the name, without its legal form", () => {
  expect(guessWebsites("M/s Surya Kiran Solar Pvt. Ltd.")).toEqual(["https://suryakiransolar.com/", "https://suryakiransolar.in/"]);
  expect(guessWebsites("Tejas Energy Solutions")).toEqual(["https://tejasenergysolutions.com/", "https://tejasenergysolutions.in/", "https://tejasenergy.com/", "https://tejasenergy.in/"]);
});

it("does not guess from a very short name or another script", () => {
  for (const name of ["ABC", "A B Co", "सूर्य सोलर"]) expect(guessWebsites(name), name).toEqual([]);
});
