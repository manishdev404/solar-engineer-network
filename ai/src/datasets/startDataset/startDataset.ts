import type { BaseCheckpointSaver } from "@langchain/langgraph";
import type { StartDataset } from "@testabc/shared";
import { keyOf, withProgress } from "../../core/progress/progress";
import type { Fetcher } from "../../tools/safeFetch/safeFetch";
import { runDataset } from "../runDataset/runDataset";

/**
 * Starts or continues one run of a list. What was kept counts only for this run, for the same sources and the same prompt,
 * so "Extract again", which is a new run, always begins with nothing.
 */
export function startDataset({ runId, source, filter, part = 0, saved, missing }: StartDataset, fetcher: Fetcher, load?: () => Promise<BaseCheckpointSaver>): Promise<string | null> {
  const name = `list:${runId}:${keyOf(source.url, source.file_urls, source.hint)}${part > 0 ? `:${part}` : ""}`;
  return withProgress(name, (progress) => runDataset(runId, source, filter, fetcher, progress, { saved, missing }), load);
}
