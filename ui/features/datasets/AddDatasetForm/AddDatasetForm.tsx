"use client";
import { ErrorText } from "@/components/ErrorText/ErrorText";
import { ALL_STATES } from "@/lib/places/places";
import { forget, useJsonStore } from "@/lib/stores/stores";
import { useAction } from "@/lib/useAction/useAction";
import { useKeptInMemory } from "@/lib/useKept/useKept";
import { useKeptForm } from "@/lib/useKeptForm/useKeptForm";
import { useOpenPage } from "@/lib/useOpenPage/useOpenPage";
import { addSources, EMPTY_LIST } from "../addSources/addSources";
import { SourceFields } from "../SourceFields/SourceFields";
import styles from "./AddDatasetForm.module.css";

/** The name of the part of the page that folds around this form. */
export const ADD_LIST = "addList";
const NO_FILES: File[] = [];

export function AddDatasetForm({ onAdded }: { onAdded: () => Promise<void> }) {
  const openPage = useOpenPage();
  const { values, field, set, clear } = useKeptForm("dataset", EMPTY_LIST);
  // A file cannot be JSON, so it stays in memory: it survives a visit to another tab, but not a refresh.
  const [files, setFiles, clearFiles] = useKeptInMemory("dataset.files", NO_FILES);
  const { busy, error, run } = useAction("dataset.add");
  return (
    <form onSubmit={(event) => {
      event.preventDefault();
      void run(async () => {
        try {
          const runId = await addSources(values, files);
          clear();
          clearFiles();
          forget(useJsonStore, `open:${ADD_LIST}`);
          openPage(`/runs/${runId}`);
        } finally {
          await onAdded(); // the dataset may be there even when the run did not start
        }
      });
    }}>
      <div className={styles.grid}>
        <label>Name of the list<input {...field("name")} required maxLength={190} placeholder="Empanelled vendors 2023-24" /></label>
        <label>Department<input {...field("department")} maxLength={120} placeholder="TGREDCO" /></label>
        <label>State<select {...field("state")}><option value="">All India, or not known</option>{ALL_STATES.map((state) => <option key={state}>{state}</option>)}</select></label>
        <label className={styles.check}><input type="checkbox" checked={values.isOfficial === "yes"} onChange={(e) => set({ isOfficial: e.target.checked ? "yes" : "no" })} /> Published by the government or a DISCOM</label>
      </div>
      <SourceFields field={field} files={files} onFiles={setFiles} />
      <label>What should be collected?
        <textarea {...field("prompt")} required minLength={5} maxLength={1000} rows={2} />
      </label>
      <button className="primary" disabled={busy}>{busy ? "Adding…" : "Add and extract"}</button>
      <ErrorText>{error}</ErrorText>
    </form>
  );
}
