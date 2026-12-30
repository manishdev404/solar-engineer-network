"use client";
import { type DatasetFilter, datasetFilterSchema, STATES } from "@testabc/shared";
import { ErrorText } from "@/components/ErrorText/ErrorText";
import { api } from "@/lib/api/api";
import { parseForm } from "@/lib/parseForm/parseForm";
import type { Dataset } from "@/lib/types/types";
import { useAction } from "@/lib/useAction/useAction";
import { useKept } from "@/lib/useKept/useKept";
import { useOpenPage } from "@/lib/useOpenPage/useOpenPage";
import { PlacePicker } from "../PlacePicker/PlacePicker";

/** Reads the whole list again, and keeps only the entries of one place. */
export function RunDataset({ dataset }: { dataset: Dataset }) {
  const openPage = useOpenPage();
  const [filter, setFilter] = useKept<DatasetFilter>(`dataset.place:${dataset.id}`, {
    state: STATES.find((name) => name === dataset.state) ?? "Maharashtra", district: null, pincode: null,
  });
  const { busy, error, run } = useAction(`dataset.runPlace:${dataset.id}`);
  return (
    <form onSubmit={(event) => {
      event.preventDefault();
      void run(async () => openPage(`/runs/${(await api.runDataset(dataset.id, parseForm(datasetFilterSchema, filter))).runId}`));
    }}>
      <PlacePicker value={filter} onChange={setFilter} />
      <button disabled={busy}>{busy ? "Starting…" : "Extract this place"}</button>
      <ErrorText>{error}</ErrorText>
    </form>
  );
}
