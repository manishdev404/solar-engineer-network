import styles from "./TrustMeter.module.css";

/** The trust score from 1 to 100 as a number and a bar. */
export function TrustMeter({ score }: { score: number | null }) {
  if (score === null) return <span className="muted">Not scored</span>;
  return (
    <span className={styles.meter} title={`Trust score ${score} of 100`}>
      {score}<span className={styles.bar} aria-hidden="true"><span className={styles.fill} style={{ width: `${score}%` }} /></span>
    </span>
  );
}
