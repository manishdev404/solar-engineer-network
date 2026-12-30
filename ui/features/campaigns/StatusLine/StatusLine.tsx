import type { NumberItem } from "@/components/Numbers/Numbers";
import styles from "./StatusLine.module.css";

/** The numbers of a campaign in one line. A zero says nothing here, so only the main number may be one. */
export function StatusLine({ items }: { items: NumberItem[] }) {
  return (
    <ul className={styles.line} aria-label="Numbers">
      {items.filter(({ value, main }) => main || value > 0).map(({ key, label, value }) => <li key={key}><strong>{value.toLocaleString("en-IN")}</strong> {label}</li>)}
    </ul>
  );
}
