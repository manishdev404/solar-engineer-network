import { STAGE_LABELS, type Stage } from "@testabc/shared";

export function StageBadge({ stage }: { stage: Stage }) {
  return <span className={`badge ${stage}`}>{STAGE_LABELS[stage]}</span>;
}
