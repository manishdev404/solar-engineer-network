import type { Dataset } from "../dataset";

export const MAX_UPLOAD_MB = 15;
export const MAX_FILES = 10;
export const UPLOAD_ENDINGS = [".pdf", ".docx", ".xlsx", ".csv", ".html", ".htm"] as const;

/** The kind of an uploaded file, from its name. An Excel sheet is rows and columns, like a CSV, and Word text with tables is like a web page. Null when we cannot read it. */
export function uploadKind(filename: string): Dataset["kind"] | null {
  const ending = /\.(pdf|csv|xlsx|docx|html?)$/i.exec(filename)?.[1]?.toLowerCase();
  if (!ending) return null;
  if (ending === "xlsx") return "csv";
  return ending === "pdf" || ending === "csv" ? ending : "html";
}

/** An uploaded file has an address in our own app, so every business found in it links back to the file. */
export const uploadAddress = (uiUrl: string, path: string) => new URL(`/dataset-files/${path}`, uiUrl).href;

/** "id/name" of an uploaded file, or null for a page on the web. */
export const uploadedPath = (url: string): string | null =>
  /^https?:\/\/[^/]+\/dataset-files\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\/[A-Za-z0-9][\w.-]{0,119})$/.exec(url)?.[1] ?? null;

/** Every source of a dataset, in the order they are read. */
export function sourcesOf(dataset: Pick<Dataset, "url" | "kind"> & { file_urls?: string[] }): { url: string; kind: Dataset["kind"] }[] {
  return [
    { url: dataset.url, kind: dataset.kind },
    ...(dataset.file_urls ?? []).map((url) => ({ url, kind: uploadKind(url) ?? dataset.kind })),
  ];
}
