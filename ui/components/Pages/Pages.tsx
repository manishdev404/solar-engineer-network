import { lastPage, PAGE_SIZES } from "@testabc/shared";
import type { ReactNode } from "react";
import type { PagesState } from "@/lib/usePages/usePages";
import styles from "./Pages.module.css";

/** A list in pages. The number of entries is chosen at the top right, and a long page has the buttons below it too. */
export function Pages({ pages, page, total, children }: {
  pages: PagesState;
  /** The page that is shown. It can be an earlier one than the chosen one, when the list has become shorter. */
  page: number; total: number; children: ReactNode;
}) {
  const { size, setPage, setSize } = pages;
  const last = lastPage(total, size);
  const steps = last > 1 && (
    <div className={styles.steps}>
      <button disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
      <span>Page {page} of {last}</span>
      <button disabled={page >= last} onClick={() => setPage(page + 1)}>Next</button>
    </div>
  );
  return (
    <>
      <div className={styles.bar}>
        <span className="muted">{total === 0 ? "No entries" : `${(page - 1) * size + 1}–${Math.min(page * size, total)} of ${total}`}</span>
        <div className={styles.end}>
          {steps}
          <label className={styles.size}>Show
            <select value={size} onChange={(e) => setSize(Number(e.target.value))}>{PAGE_SIZES.map((n) => <option key={n}>{n}</option>)}</select>
            per page</label>
        </div>
      </div>
      {children}
      {steps && <div className={styles.bar}><div className={styles.end}>{steps}</div></div>}
    </>
  );
}
