import styles from "./Numbers.module.css";

export interface NumberItem { key: string; label: string; value: number; main?: boolean; pressed?: boolean; onPress?: () => void }

/** A row of numbers. One with `onPress` is a button that shows what is behind it. */
export function Numbers({ items }: { items: NumberItem[] }) {
  return (
    <ul className={styles.numbers}>
      {items.map(({ key, label, value, main, pressed, onPress }) => {
        const look = [main && styles.main, value === 0 && !main && styles.zero].filter(Boolean).join(" ");
        const inside = <><strong>{value.toLocaleString("en-IN")}</strong><span>{label}</span></>;
        return <li key={key}>{onPress ? <button type="button" className={look} aria-pressed={pressed ?? false} onClick={onPress}>{inside}</button> : <div className={look}>{inside}</div>}</li>;
      })}
    </ul>
  );
}
