import { LEAD_STAGES, type LeadStage, STAGE_LABELS } from "@testabc/shared";
import styles from "./StageFilter.module.css";

/** The status filter, in the order in which a lead moves, with the number of companies at each step. */
export function StageFilter({ stage, counts, onChange }: {
  stage: LeadStage | ""; counts: Record<LeadStage, number> | null; onChange: (stage: LeadStage | "") => void;
}) {
  const all = counts && Object.values(counts).reduce((sum, count) => sum + count, 0);
  const button = (value: LeadStage | "", text: string, count: number | null) => (
    <button key={value} aria-pressed={stage === value} onClick={() => onChange(value)}>{text}{count !== null && <b>{count}</b>}</button>
  );
  return (
    <div className={styles.stages} role="group" aria-label="Status">
      {button("", "All", all)}
      {LEAD_STAGES.map((one) => button(one, STAGE_LABELS[one], counts && counts[one]))}
    </div>
  );
}
