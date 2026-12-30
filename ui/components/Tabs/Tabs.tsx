import type { ReactNode } from "react";
import styles from "./Tabs.module.css";

/** A few choices of which one is open. */
export function Tabs<T extends string>({ label, options, value, onChange }: {
  label: string; options: { value: T; text: ReactNode }[]; value: T; onChange: (value: T) => void;
}) {
  return (
    <div className={styles.tabs} role="group" aria-label={label}>
      {options.map((one) => <button key={one.value} type="button" aria-pressed={one.value === value} onClick={() => onChange(one.value)}>{one.text}</button>)}
    </div>
  );
}
