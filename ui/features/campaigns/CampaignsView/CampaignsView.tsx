"use client";
import { GROUP_LABELS, MEMBER_GROUPS } from "@testabc/shared";
import Link from "next/link";
import { Loading } from "@/components/Loading/Loading";
import { Numbers } from "@/components/Numbers/Numbers";
import { api } from "@/lib/api/api";
import { day } from "@/lib/format/format";
import type { CampaignGroup } from "@/lib/types/types";
import { useLoad } from "@/lib/useLoad/useLoad";
import { STAGE_LABEL } from "../StageLine/StageLine";

export const groupTotals = ({ segments, audience }: CampaignGroup) => [
  { key: "before", label: "Partners before this campaign", value: audience?.classes.partner ?? 0 },
  { key: "all", label: "In this campaign", value: segments.reduce((sum, one) => sum + one.companies + one.testers, 0), main: true },
  ...MEMBER_GROUPS.map((group) => ({ key: group, label: GROUP_LABELS[group], value: segments.reduce((sum, one) => sum + one.groups[group], 0) })),
];

export function CampaignsView() {
  const { data, error } = useLoad("campaigns", api.campaigns);
  if (!data) return <Loading error={error} />;
  return (
    <>
      <h1>Campaigns</h1>
      <p className="muted">No company is ever contacted. Emails go only to your own test inbox, or are only recorded when it is not set up. Real companies stay "prepared, not sent".</p>
      {data.length === 0 && <div className="card"><p>There is no campaign yet.</p><Link className="button" href="/goals">Start with a goal</Link></div>}
      {data.map((group) => (
        <section className="card" key={group.runId}>
          <h2><Link href={`/campaigns/${group.runId}`}>{group.goal}</Link></h2>
          <p className="muted">{day(group.createdAt)}{group.audience && ` · ${group.audience.place}`}</p>
          <Numbers items={groupTotals(group)} />
          <p>{group.segments.map(({ id, name, stage }) => <span key={id}>{name} <span className={`badge ${stage}`}>{STAGE_LABEL[stage]}</span>{" "}</span>)}</p>
        </section>
      ))}
    </>
  );
}
