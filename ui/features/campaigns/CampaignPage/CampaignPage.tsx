"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Loading } from "@/components/Loading/Loading";
import { Tabs } from "@/components/Tabs/Tabs";
import { api } from "@/lib/api/api";
import { useKept } from "@/lib/useKept/useKept";
import { useLoad } from "@/lib/useLoad/useLoad";
import { groupTotals } from "../CampaignsView/CampaignsView";
import { SegmentView } from "../SegmentView/SegmentView";
import { STAGE_LABEL } from "../StageLine/StageLine";
import { StatusLine } from "../StatusLine/StatusLine";

/** One campaign: the numbers of all its segments, and one segment at a time below. */
export function CampaignPage() {
  const { id } = useParams<{ id: string }>();
  const { data, error, reload } = useLoad(`campaignOf:${id}`, () => api.campaignOf(id));
  const [open, setOpen] = useKept(`campaign.segment:${id}`, "");
  if (!data) return <Loading error={error} />;
  const segment = data.segments.find((one) => one.id === open) ?? data.segments[0];
  return (
    <>
      <p><Link href="/campaigns">Campaigns</Link> · <Link href={`/goals/${id}`}>The goal and its log</Link></p>
      <h1>{data.goal}</h1>
      <StatusLine items={groupTotals(data)} />
      <Tabs label="Segments" value={segment?.id ?? ""} onChange={setOpen}
        options={data.segments.map((one) => ({ value: one.id, text: `${one.name} (${one.companies}) · ${STAGE_LABEL[one.stage]}` }))} />
      {segment && <SegmentView key={segment.id} id={segment.id} audience={data.audience} onChanged={reload} />}
    </>
  );
}
