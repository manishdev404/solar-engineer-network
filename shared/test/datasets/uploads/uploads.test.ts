import { expect, it } from "vitest";
import { uploadAddress, uploadedPath, uploadKind } from "../../../src";

const path = "11111111-1111-4111-8111-111111111111/vendor-list.pdf";

it("knows the files we can read", () =>
  expect(["a.PDF", "a.csv", "a.htm", "a.html", "a.xlsx", "a.docx", "a.xls", "a.doc", "pdf"].map(uploadKind))
    .toEqual(["pdf", "csv", "html", "html", "csv", "html", null, null, null]));

it("finds the file again from its address, on any host", () => {
  expect(uploadedPath(uploadAddress("http://localhost:3000", path))).toBe(path);
  expect(uploadedPath(uploadAddress("https://app.example/", path))).toBe(path);
});

it("does not mistake other addresses for an upload", () => {
  for (const url of ["https://list.example/list.pdf", `https://a.example/${path}`, `https://a.example/dataset-files/${path}/../../x`,
    "https://a.example/dataset-files/11111111-1111-4111-8111-111111111111/..%2Fsecret"]) {
    expect(uploadedPath(url), url).toBeNull();
  }
});
