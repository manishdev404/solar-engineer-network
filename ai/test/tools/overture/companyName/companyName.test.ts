import { expect, it } from "vitest";
import { compareNames } from "../../../../src/tools/overture/companyName/companyName";

it("reads the same company name however a list writes it", () => {
  for (const [a, b] of [
    ["M/s. Four Solar Energy Systems Pvt. Ltd.", "Four Solar Energy System"], ["Junna Solar Systems P. Ltd", "Junna Solar Systems Limited"],
    ["Kapil Power and Infra Pvt.Ltd.", "Kapil Power & Infra"], ["Sri Balaji Solar Energies", "SRI BALAJI SOLAR ENERGY"], ["VISION SOLUTIONS", "visionsolutions"],
  ] as const) expect(compareNames(a, b), `${a} / ${b}`).toBe("same");
});

it("does not take a similar name for the same one", () => {
  expect(compareNames("Renew Solar", "Kidney Renew Medical Center")).toBe("other");
  expect(compareNames("Surya Solar", "Surya Power")).toBe("other");
  expect(compareNames("Pvt Ltd", "Private Limited")).toBe("other");
  expect(compareNames("Surya Solar", "Surya Solar Traders")).toBe("start");
  expect(compareNames("Surya", "Surya Solar Traders")).toBe("other");
});
