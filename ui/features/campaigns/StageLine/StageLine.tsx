import type { SegmentStage } from "@/lib/types/types";
import styles from "./StageLine.module.css";

const STEPS = ["Choose the email", "Check and approve", "Send", "Follow up"];
/** The step that is open now. A rejected segment has no step. */
const AT: Record<SegmentStage, number> = { choose: 0, write_rest: 1, review: 1, approved: 2, sent: 3, ended: 4, rejected: -1 };
export const STAGE_LABEL: Record<SegmentStage, string> = {
  choose: "Choose an email", write_rest: "Translation missing", review: "Ready to check", approved: "Approved, not sent", sent: "Sent", rejected: "Rejected", ended: "Ended",
};

export function StageLine({ stage }: { stage: SegmentStage }) {
  if (stage === "rejected") return null;
  const at = AT[stage];
  return (
    <ol className={styles.line} aria-label="Steps">
      {STEPS.map((step, i) => <li key={step} className={i < at ? styles.done : i === at ? styles.now : undefined} aria-current={i === at ? "step" : undefined}>{i + 1}. {step}</li>)}
    </ol>
  );
}
