import { beforeEach, expect, it, vi } from "vitest";
import { callStructured } from "../../../src/core/model/model";
import { applyRecipe } from "../../../src/datasets/applyRecipe/applyRecipe";
import { fileLinks } from "../../../src/datasets/fileLinks/fileLinks";
import { planRecipe } from "../../../src/datasets/learnRecipe/learnRecipe";
import type { SourcePage } from "../../../src/datasets/readSource/readSource";
import { readHtml } from "../../../src/tools/readHtml/readHtml";
import { business, fakeFetcher, recipe, source } from "../../helpers/helpers";

vi.mock("../../../src/core/model/model", async (original) => ({ ...(await original<typeof import("../../../src/core/model/model")>()), callStructured: vi.fn() }));
const model = vi.mocked(callStructured);
const url = "https://list.example/vendors";
const list = "https://cdn.example/files/firms-2026.csv";
const html = readHtml(`<body><p>Approved firms</p><table>
  <tr><td>List of approved solar firms 2026</td><td><a href="${list}">Download</a></td></tr>
  <tr><td>Application form</td><td><a href="/form.pdf#top">Form</a></td></tr></table>
  <a href="/about">About us</a><a href="mailto:a@list.example">Download by mail</a></body>`);
const page: SourcePage = { kind: "html", url, html, text: html.text };
const context = (pages: Parameters<typeof fakeFetcher>[0]) => ({ fetcher: fakeFetcher(pages), runId: "r", log: vi.fn(async () => {}) });
beforeEach(() => { model.mockReset(); });

it("finds the files of a page, with the words around a short link", () => {
  expect(fileLinks(page)).toEqual([
    { url: list, label: "List of approved solar firms 2026 Download" }, { url: "https://list.example/form.pdf", label: "Application form Form" },
  ]);
  expect(fileLinks({ ...page, url: "http://localhost:3000/dataset-files/11111111-1111-4111-8111-111111111111/a.html" })).toEqual([]);
});

it("plans to open only files that are on the page", async () => {
  model.mockResolvedValue(recipe({ files: [list, "https://evil.example/x.pdf"] }));
  expect(await planRecipe(source({ url }), [page], null)).toMatchObject({ files: [list], mode: "ai" });
  expect(model.mock.calls[0]?.[0].prompt.user).toContain(list);
});

it("reads the companies of a linked file, and says when a file did not open", async () => {
  model.mockImplementation(async ({ prompt }) => ({ businesses: prompt.user.includes("9000000001") ? [business({ evidenceText: "Example Surya Solar 9000000001", phone: "9000000001" })] : [] }));
  const ctx = context({ [list]: "name,phone\nExample Surya Solar,9000000001" });
  const plan = recipe({ mode: "ai", files: [list, "https://list.example/form.pdf"] });
  const result = await applyRecipe(source({ url }), plan, ctx, [page]);
  if (result.status !== "ok") throw new Error(result.status);
  expect(result.records).toMatchObject([{ phone: "9000000001", sourceUrl: list }]);
  expect(result.incomplete).toContain("form.pdf (http_404)");
});
