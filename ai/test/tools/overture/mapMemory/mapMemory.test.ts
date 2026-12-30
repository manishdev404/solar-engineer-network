import { expect, it } from "vitest";
import { mapMemory } from "../../../../src/tools/overture/mapMemory/mapMemory";

const usual = { memory_limit: "1GB", threads: "2" };

it("keeps the usual memory without the setting, also when its line in .env is empty", () => {
  expect(mapMemory(usual, {})).toEqual(usual);
  expect(mapMemory(usual, { MAP_MEMORY_MB: " " })).toEqual(usual);
});

it("uses less memory and one thread on a small server", () => {
  expect(mapMemory(usual, { MAP_MEMORY_MB: "150" })).toEqual({ memory_limit: "150MB", threads: "1" });
  expect(() => mapMemory(usual, { MAP_MEMORY_MB: "5" })).toThrow();
});
