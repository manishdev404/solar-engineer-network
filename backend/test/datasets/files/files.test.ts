import { uploadedPath } from "@testabc/shared";
import { beforeEach, expect, it, vi } from "vitest";
import { db } from "../../../src/core/db/db";
import { readFile, storeFile } from "../../../src/modules/datasets/files/files.service";

vi.mock("../../../src/core/db/db", () => ({ db: vi.fn() }));
vi.mock("../../../src/core/env/env", () => ({ loadEnv: () => ({ UI_URL: "http://localhost:3000" }) }));

const bucket = { upload: vi.fn(), download: vi.fn() };
const createBucket = vi.fn();
const pdf = Buffer.from("%PDF-1.4 rest");

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(db).mockReturnValue({ storage: { from: () => bucket, createBucket } } as unknown as ReturnType<typeof db>);
  bucket.upload.mockResolvedValue({ error: null });
});

it("stores a file and gives it an address that leads back to it", async () => {
  const { url, kind } = await storeFile("../Vendor list (2024).pdf", pdf);
  expect(kind).toBe("pdf");
  expect(url).toMatch(/\/Vendor-list-2024-\.pdf$/);
  expect(bucket.upload.mock.calls[0]?.[0]).toBe(uploadedPath(url));
});

it("still gives a usable name when the original has no plain letters", async () => {
  const { url } = await storeFile("यादी.csv", Buffer.from("name\nA"));
  expect(uploadedPath(url)).not.toBeNull();
});

it("makes the private bucket on the first upload", async () => {
  bucket.upload.mockResolvedValueOnce({ error: { message: "Bucket not found" } });
  await storeFile("a.pdf", pdf);
  expect(createBucket).toHaveBeenCalledWith("dataset-files", expect.objectContaining({ public: false }));
  expect(bucket.upload).toHaveBeenCalledTimes(2);
});

it("refuses other types, empty files and a file that is not what its name says", async () => {
  await expect(storeFile("a.xls", pdf)).rejects.toThrow("or .xlsx first");
  await expect(storeFile("a.pdf", Buffer.alloc(0))).rejects.toThrow("empty");
  await expect(storeFile("a.pdf", Buffer.from("hello"))).rejects.toThrow("not a real PDF");
  await expect(storeFile("a.csv", Buffer.from([80, 75, 0, 0]))).rejects.toThrow("not a real CSV");
  await expect(storeFile("a.xlsx", pdf)).rejects.toThrow("not a real XLSX");
  expect(bucket.upload).not.toHaveBeenCalled();
  expect((await storeFile("a.xlsx", Buffer.from("PK rest"))).kind).toBe("csv");
});

it("stores a Word file under its own ending, and refuses an old one", async () => {
  await expect(storeFile("a.docx", pdf)).rejects.toThrow("not a real DOCX");
  await expect(storeFile("a.doc", Buffer.from("old"))).rejects.toThrow("as .docx");
  const { url, kind } = await storeFile("यादी.docx", Buffer.from("PK rest"));
  expect(kind).toBe("html");
  expect(url).toMatch(/\.docx$/);
  expect(bucket.upload.mock.calls[0]?.[2]).toEqual({ contentType: expect.stringContaining("wordprocessingml") });
});

it("says when a file is gone", async () => {
  bucket.download.mockResolvedValue({ data: null });
  await expect(readFile("x/y.pdf")).rejects.toThrow("not found");
});
