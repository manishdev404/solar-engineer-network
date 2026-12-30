import { beforeEach, expect, it, vi } from "vitest";
import { backend } from "../../../src/core/backendClient/backendClient";
import { applyRecipe } from "../../../src/datasets/applyRecipe/applyRecipe";
import { fakeFetcher, fixture, recipe, source } from "../../helpers/helpers";

vi.mock("../../../src/core/backendClient/backendClient", () => ({ backend: { datasetFile: vi.fn() } }));
const file = vi.mocked(backend.datasetFile);
const path = "11111111-1111-4111-8111-111111111111/list.html";
const url = `http://localhost:3000/dataset-files/${path}`;
const context = () => ({ fetcher: { ...fakeFetcher({}), fetchPage: vi.fn() }, runId: "r", log: vi.fn(async () => {}) });
beforeEach(() => { file.mockReset(); });

it("reads an uploaded file from the backend, never from the web, and links records to it", async () => {
  file.mockResolvedValue(Buffer.from(fixture("vendors.html")));
  const ctx = context();
  // The file has a "next page" link, but it is only one file.
  const result = await applyRecipe(source({ url }), recipe({ pagination: { nextSelector: "a[rel=next]" } }), ctx);
  if (result.status !== "ok") throw new Error(result.status);
  expect(result.records).toHaveLength(3);
  expect(result.records[0]?.sourceUrl).toBe(url);
  expect(file).toHaveBeenCalledExactlyOnceWith(path);
  expect(ctx.fetcher.fetchPage).not.toHaveBeenCalled();
});

it("reports a file that cannot be loaded", async () => {
  file.mockRejectedValue(new Error("This file was not found."));
  expect(await applyRecipe(source({ url }), recipe(), context())).toEqual({ status: "failed", reason: "This file was not found." });
});
