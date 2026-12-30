import { expect, it } from "vitest";
import { pageOf, PAGE_SIZES, pageSchema } from "../../src/index";

const all = Array.from({ length: 23 }, (_, i) => i + 1);

it("cuts a list into pages, and gives the last one when the chosen one is gone", () => {
  expect(pageOf(all, { page: 1, size: 10 })).toEqual({ rows: all.slice(0, 10), total: 23, page: 1 });
  expect(pageOf(all, { page: 9, size: 10 })).toEqual({ rows: [21, 22, 23], total: 23, page: 3 });
  expect(pageOf([], { page: 2, size: 10 })).toEqual({ rows: [], total: 0, page: 1 });
});

it("takes every offered size, and refuses more than 100 and page 0", () => {
  for (const size of PAGE_SIZES) expect(pageSchema.parse({ size: String(size) })).toEqual({ page: 1, size });
  for (const wrong of [{ size: 101 }, { page: 0 }, { size: "x" }]) expect(pageSchema.safeParse(wrong).success).toBe(false);
});
