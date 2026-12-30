"use client";
import { SAMPLE_SIZES } from "@testabc/shared";
import { ErrorText } from "@/components/ErrorText/ErrorText";
import { api } from "@/lib/api/api";
import type { Dataset, DatasetSample } from "@/lib/types/types";
import { useAction } from "@/lib/useAction/useAction";
import { useKept, useKeptInMemory } from "@/lib/useKept/useKept";
import { SampleRecords } from "../SampleRecords/SampleRecords";

/** Try the prompt on a few records, compare them with the source, then confirm or change the prompt. */
export function TestDataset({ dataset, reload }: { dataset: Dataset; reload: () => Promise<void> }) {
  const [prompt, setPrompt] = useKept(`dataset.prompt:${dataset.id}`, dataset.hint ?? "");
  const [size, setSize] = useKept<number>(`dataset.size:${dataset.id}`, 20);
  const [sample, setSample] = useKeptInMemory<DatasetSample | null>(`dataset.sample:${dataset.id}`, null);
  const { busy, error, run } = useAction(`dataset.test:${dataset.id}`);
  const test = () => void run(async () => {
    setSample(null);
    try {
      setSample(await api.testDataset(dataset.id, prompt, size));
    } finally {
      await reload(); // a test changes the status, even when it fails
    }
  });
  return (
    <>
      <label>Prompt<textarea rows={3} maxLength={1000} value={prompt} onChange={(e) => { setPrompt(e.target.value); setSample(null); }} /></label>
      <div className="row">
        <label>Records to test
          <select value={size} onChange={(e) => setSize(Number(e.target.value))}>{SAMPLE_SIZES.map((n) => <option key={n}>{n}</option>)}</select>
        </label>
        <button disabled={busy || prompt.trim().length < 5} onClick={test}>{busy ? "Working…" : "Test"}</button>
      </div>
      {dataset.status === "ready" && !sample && <p className="muted">Testing again means you must confirm the records again.</p>}
      <ErrorText>{error}</ErrorText>
      {sample && (
        <>
          <p>Got {sample.records.length} records. Compare each one with its source, in the last column.</p>
          <SampleRecords records={sample.records} />
          {dataset.status !== "ready" && (
            <div className="row">
              <button className="primary" disabled={busy} onClick={() => void run(async () => { await api.approveDataset(dataset.id); await reload(); })}>
                These records are correct
              </button>
              <span className="muted">Goals search only confirmed datasets. Wrong? Change the prompt and test again.</span>
            </div>
          )}
        </>
      )}
    </>
  );
}
