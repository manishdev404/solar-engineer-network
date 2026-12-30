import { expect, it } from "vitest";
import { completeJobSchema, datasetJobSchema, mapJobSchema, mapSearchSchema, saveFromMapSchema } from "../../src/index";

const pune = { state: "Maharashtra", district: "Pune", pincode: null };

it("needs a supported state and a district. The PIN code can be left out", () => {
  expect(mapSearchSchema.safeParse(pune).success).toBe(true);
  expect(mapSearchSchema.safeParse({ ...pune, pincode: "411038" }).success).toBe(true);
  for (const wrong of [{ ...pune, state: "Goa" }, { ...pune, district: " " }, { ...pune, pincode: "011038" }]) expect(mapSearchSchema.safeParse(wrong).success).toBe(false);
  expect(saveFromMapSchema.safeParse({ ...pune, placeIds: [] }).success).toBe(false);
});

it("is never taken for another kind of job", () => {
  const job = { mapPlaces: { ...pune, placeIds: ["a"] } };
  expect(mapJobSchema.safeParse(job).success).toBe(true);
  expect(datasetJobSchema.safeParse(job).success || completeJobSchema.safeParse(job).success).toBe(false);
});
