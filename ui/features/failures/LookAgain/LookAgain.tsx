"use client";
import { BATCH_SIZES } from "@testabc/shared";
import { ErrorText } from "@/components/ErrorText/ErrorText";
import { api } from "@/lib/api/api";
import type { Place } from "@/lib/places/places";
import { useAction } from "@/lib/useAction/useAction";
import { useKept } from "@/lib/useKept/useKept";
import { useOpenPage } from "@/lib/useOpenPage/useOpenPage";

/** Tries the map, the website and the web once more, for the companies that waited longest of those that the filters show. */
export function LookAgain({ filter, waiting }: { filter: Place & { search: string; datasetId: string; runId: string }; waiting: number }) {
  const openPage = useOpenPage();
  const [size, setSize] = useKept<number>("failures.size", BATCH_SIZES[0]);
  const { busy, error, run } = useAction("failures.lookAgain");
  const start = () => void run(async () => {
    const { runId } = await api.lookAgain({
      state: filter.state || undefined, district: filter.district || undefined, pincode: filter.pincode || undefined,
      search: filter.search || undefined, datasetId: filter.datasetId || undefined, runId: filter.runId || undefined, size,
    });
    openPage(`/runs/${runId}`);
  });
  return (
    <>
      <div className="row">
        <label>At once
          <select value={size} onChange={(e) => setSize(Number(e.target.value))}>{BATCH_SIZES.map((n) => <option key={n}>{n}</option>)}</select>
        </label>
        <button className="primary" disabled={busy || waiting === 0} onClick={start}>{busy ? "Starting…" : `Look again for ${Math.min(size, waiting)}`}</button>
      </div>
      <ErrorText>{error}</ErrorText>
    </>
  );
}
