import type { SegmentDetail } from "@/lib/types/types";
import { stepName, stepOf } from "../StageLine/StageLine";
import { ApprovedStep } from "./ApprovedStep";
import { ChosenStep } from "./ChosenStep";
import { SentStep } from "./SentStep";

/** A finished step, only to look at. Nothing here can change the segment. */
export function PastStep({ detail, step, onBack }: { detail: SegmentDetail; step: number; onBack: () => void }) {
  return (
    <>
      <div className="card" role="status">
        <p>You are looking at a finished step: <strong>{stepName(step)}</strong>. It is locked, so you can read it but not change it.</p>
        <button type="button" onClick={onBack}>Back to {stepName(stepOf(detail.campaign.stage))}</button>
      </div>
      {step === 0 && <ChosenStep detail={detail} />}
      {step === 1 && <ApprovedStep detail={detail} />}
      {step === 2 && <SentStep detail={detail} />}
    </>
  );
}
