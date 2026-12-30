import type { SegmentStage } from "@/lib/types/types";
import styles from "./StageLine.module.css";

const STEPS = ["Choose the email", "Check and approve", "Send", "Follow up"];
/** The step that is open now. A rejected segment has no step. An ended one stays at the last. */
const AT: Record<SegmentStage, number> = { choose: 0, write_rest: 1, review: 1, approved: 2, sent: 3, ended: 3, rejected: -1 };
export const STAGE_LABEL: Record<SegmentStage, string> = {
  choose: "Choose an email", write_rest: "Translation missing", review: "Ready to check", approved: "Approved, not sent", sent: "Sent", rejected: "Rejected", ended: "Ended",
};
export const stepOf = (stage: SegmentStage) => AT[stage];
export const stepName = (step: number) => STEPS[step] ?? "";

/** The steps of a segment. A finished one can be opened to look at it, and one that is still to come cannot. */
export function StageLine({ stage, viewed, onView }: { stage: SegmentStage; viewed: number; onView: (step: number) => void }) {
  if (stage === "rejected") return null;
  const at = AT[stage];
  return (
    <ol className={styles.line} aria-label="Steps">
      {STEPS.map((step, i) => {
        const isDone = i < at || stage === "ended";
        return (
          <li key={step} className={isDone || i === at ? styles.reached : undefined}>
            <button type="button" disabled={i > at} aria-current={i === viewed ? "step" : undefined} onClick={() => onView(i)}>
              {i + 1}. {step}{isDone && <span className={styles.note}> · Done</span>}
            </button>
          </li>
        );
      })}
    </ol>
  );
}
