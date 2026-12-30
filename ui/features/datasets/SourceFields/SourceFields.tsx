"use client";
import { MAX_FILES, MAX_UPLOAD_MB, UPLOAD_ENDINGS } from "@testabc/shared";
import { useEffect, useRef } from "react";
import type { Field } from "@/lib/useKeptForm/useKeptForm";
import styles from "../AddDatasetForm/AddDatasetForm.module.css";
import type { ListDraft } from "../addSources/addSources";

/** A web address, files from this computer, or both. */
export function SourceFields({ field, files, onFiles }: { field: Field<ListDraft>; files: File[]; onFiles: (files: File[]) => void }) {
  const input = useRef<HTMLInputElement>(null);
  // React cannot set a file box, so the kept files are put back by hand. Then the browser shows their names again.
  useEffect(() => {
    const chosen = new DataTransfer();
    for (const file of files) chosen.items.add(file);
    if (input.current) input.current.files = chosen.files;
  }, [files]);
  return (
    <fieldset>
      <legend>Web address, files, or both. They are read together.</legend>
      <div className={styles.grid}>
        <label>Files<input ref={input} type="file" multiple accept={UPLOAD_ENDINGS.join(",")} onChange={(e) => onFiles([...(e.target.files ?? [])])} /></label>
        <label>Web address<input {...field("url")} type="url" placeholder="https://…" /></label>
        <label>The address opens a<select {...field("kind")}><option value="html">Web page</option><option value="pdf">PDF</option><option value="csv">CSV or Excel</option></select></label>
      </div>
      <p className="muted">Up to {MAX_FILES} PDF, Word (.docx), Excel (.xlsx), CSV or HTML files, {MAX_UPLOAD_MB} MB each. Compare a scanned PDF with the result: a digit can be misread.
        Your files stay chosen while you visit other tabs. After a page refresh, choose them again.</p>
    </fieldset>
  );
}
