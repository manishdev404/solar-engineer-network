"use client";
import type { Audience } from "@testabc/shared";
import { KeptDetails } from "@/components/KeptDetails/KeptDetails";
import { AudienceBoxes } from "@/features/goals/AudienceBoxes/AudienceBoxes";
import { HandCheck } from "@/features/leads/HandCheck/HandCheck";
import { HandChecks } from "@/features/leads/HandChecks/HandChecks";
import { api } from "@/lib/api/api";
import type { SegmentDetail } from "@/lib/types/types";
import { HistoryList } from "../HistoryList/HistoryList";

/** Why the segment is as it is, and what was done with it. */
export function AboutPanel({ detail: { campaign, history }, audience }: { detail: SegmentDetail; audience: Audience | null }) {
  const runId = campaign.run_id;
  return (
    <>
      <div className="card">
        <p><strong>Why these companies:</strong> {campaign.segment_reason}</p>
        <p><strong>Why this offer:</strong> {campaign.offer_reason}</p>
        <HandChecks><HandCheck businessId={null} outputType="segment" aiOutput={`${campaign.segment_name}: ${campaign.segment_reason}`} /></HandChecks>
      </div>
      {audience && runId && <KeptDetails name={`segment.audience:${campaign.id}`} title="How the companies of this goal were chosen"><AudienceBoxes audience={audience} chosenLabel="Chosen" name={runId} load={() => api.behindGoal(runId)} /></KeptDetails>}
      <KeptDetails name={`segment.history:${campaign.id}`} title={`History (${history.length})`}><HistoryList history={history} /></KeptDetails>
    </>
  );
}
