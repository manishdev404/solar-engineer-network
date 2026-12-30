import { randomUUID } from "node:crypto";
import { type Dataset, MAX_UPLOAD_MB, uploadAddress, uploadKind } from "@testabc/shared";
import { db } from "../../../core/db/db";
import { loadEnv } from "../../../core/env/env";
import { AppError } from "../../../core/errors/errors";

/** Private: a file is opened only through a short link that we give to signed-in staff. */
const BUCKET = "dataset-files";
const LINK_SECONDS = 300;
// HTML is stored as plain text, so opening it never runs its scripts.
const CONTENT_TYPES: Record<Dataset["kind"], string> = { pdf: "application/pdf", csv: "text/csv", html: "text/plain" };

/** Office files are zips, and their kind says only how they are read. */
const OFFICE_TYPES = {
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};
const officeEnding = (filename: string) => /\.(xlsx|docx)$/i.exec(filename)?.[1]?.toLowerCase() as keyof typeof OFFICE_TYPES | undefined;

const safeName = (filename: string) =>
  filename.replace(/[^\w.-]+/g, "-").replace(/^[^A-Za-z0-9]+/, "").slice(-100).replace(/^[^A-Za-z0-9]+/, "");

/** The name can say anything, so look at the content too. */
function looksRight(filename: string, kind: Dataset["kind"], body: Buffer): boolean {
  if (officeEnding(filename)) return body.subarray(0, 2).toString("latin1") === "PK"; // it is a zip
  if (kind === "pdf") return body.subarray(0, 1024).includes("%PDF-");
  return !body.subarray(0, 4096).includes(0); // a text file has no zero bytes
}

export async function storeFile(filename: string, body: Buffer): Promise<{ url: string; kind: Dataset["kind"] }> {
  const kind = uploadKind(filename);
  if (!kind) throw new AppError(400, "BAD_FILE_TYPE", "Upload a PDF, Word (.docx), Excel (.xlsx), CSV or HTML file. Save an old .doc or .xls file as .docx or .xlsx first.");
  if (body.length === 0) throw new AppError(400, "EMPTY_FILE", "This file is empty.");
  if (!looksRight(filename, kind, body)) throw new AppError(400, "BAD_FILE", `${filename} is not a real ${filename.split(".").at(-1)?.toUpperCase()} file.`);

  const name = safeName(filename);
  const path = `${randomUUID()}/${uploadKind(name) ? name : `file.${officeEnding(filename) ?? kind}`}`;
  const office = officeEnding(filename);
  const upload = () => db().storage.from(BUCKET).upload(path, body, { contentType: office ? OFFICE_TYPES[office] : CONTENT_TYPES[kind] });
  let { error } = await upload();
  if (error && /bucket not found/i.test(error.message)) {
    // The first upload ever. If two arrive together, one of them finds the bucket already there.
    await db().storage.createBucket(BUCKET, { public: false, fileSizeLimit: MAX_UPLOAD_MB * 1024 * 1024 });
    ({ error } = await upload());
  }
  if (error) throw new Error(`could not store the file: ${error.message}`);
  return { url: uploadAddress(loadEnv().UI_URL, path), kind };
}

const notFound = () => new AppError(404, "NOT_FOUND", "This file was not found.");

export async function fileLink(path: string): Promise<string> {
  const { data } = await db().storage.from(BUCKET).createSignedUrl(path, LINK_SECONDS);
  if (!data) throw notFound();
  return data.signedUrl;
}

export async function readFile(path: string): Promise<Buffer> {
  const { data } = await db().storage.from(BUCKET).download(path);
  if (!data) throw notFound();
  return Buffer.from(await data.arrayBuffer());
}
