import type { Dataset, SourceMark } from "@testabc/shared";

export const markOf = (dataset: Dataset): SourceMark =>
  ({ url: dataset.url, files: dataset.file_urls ?? [], prompt: dataset.hint, broken: dataset.status === "broken" });

/** What is different since the run read the list, or null. A run from before we kept this has no mark, so nothing can be compared. */
export function changeOf(before: SourceMark | undefined, dataset: Dataset): string | null {
  if (!before) return null;
  const now = markOf(dataset);
  if (now.url !== before.url) return "The web address has changed";
  if (now.files.join("\n") !== before.files.join("\n")) return "The files have changed";
  if (now.prompt !== before.prompt) return "The prompt has changed";
  // A run that began with a broken plan makes a new one itself.
  return now.broken && !before.broken ? "The page has another layout" : null;
}
