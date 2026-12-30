import { type Audience, countGroups, type MemberGroup, oneForEach } from "@testabc/shared";
import { db, maybe, must } from "../../../core/db/db";
import { AppError } from "../../../core/errors/errors";
import { latestAnswer } from "../latestAnswer/latestAnswer";

const MAX_SEGMENTS = 300;
interface Row {
  id: string; run_id: string; segment_name: string; status: string; ended_at: string | null; version_id: string | null; created_at: string; approved_at: string | null; total_cost: number;
  campaign_templates: { kind: string }[];
  campaign_members: {
    status: string; response: string | null; responded_at: string | null;
    businesses: { id: string; copy_of: string | null; is_test: boolean; opted_out_at: string | null; closed_as: string | null; response: string | null; responded_at: string | null };
  }[];
}
/** What a person has to do next with a segment. */
export type SegmentStage = "choose" | "write_rest" | "review" | "approved" | "sent" | "rejected" | "ended";
export interface Segment { id: string; name: string; stage: SegmentStage; companies: number; testers: number; totalCost: number; groups: Record<MemberGroup, number> }
export interface CampaignGroup { runId: string; goal: string; createdAt: string; audience: Audience | null; segments: Segment[] }

const COLUMNS = `id, run_id, segment_name, status, ended_at, version_id, created_at, approved_at, total_cost, campaign_templates(kind),
  campaign_members(status, response, responded_at, businesses(id, copy_of, is_test, opted_out_at, closed_as, response, responded_at))`;

export function stageOfSegment({ status, ended_at, version_id, texts }: { status: string; ended_at: string | null; version_id: string | null; texts: number }): SegmentStage {
  if (ended_at) return "ended";
  if (status !== "draft") return status as SegmentStage;
  if (!version_id) return "choose";
  return texts > 0 ? "review" : "write_rest";
}

function toSegment(row: Row): Segment {
  // The copy stands for its company, so only our own test entries are extra.
  const members = oneForEach(row.campaign_members, ({ businesses }) => businesses);
  const testers = members.filter(({ businesses }) => businesses.is_test && !businesses.copy_of).length;
  return {
    id: row.id, name: row.segment_name, stage: stageOfSegment({ ...row, texts: row.campaign_templates.length }), testers, companies: members.length - testers, totalCost: row.total_cost,
    groups: countGroups(members.map(({ status, businesses, ...note }) => ({ status, response: latestAnswer(note, businesses, row.approved_at), optedOut: businesses.opted_out_at !== null, closedAs: businesses.closed_as }))),
  };
}

async function toGroups(rows: Row[]): Promise<CampaignGroup[]> {
  const ids = [...new Set(rows.map((row) => row.run_id))];
  if (ids.length === 0) return [];
  const runs = await must(db().from("runs").select("id, goal, audience, created_at").in("id", ids).order("created_at", { ascending: false }));
  return runs.map((run) => ({
    runId: run.id, goal: run.goal, createdAt: run.created_at, audience: run.audience, segments: rows.filter((row) => row.run_id === run.id).map(toSegment).sort((a, b) => a.name.localeCompare(b.name)),
  }));
}

/** The Campaigns tab: one entry for each goal that has segments. */
export async function allCampaigns(): Promise<CampaignGroup[]> {
  return toGroups(await must(db().from("campaigns").select(COLUMNS).not("run_id", "is", null).order("created_at", { ascending: false }).limit(MAX_SEGMENTS)) as unknown as Row[]);
}

export async function oneCampaign(runId: string): Promise<CampaignGroup> {
  if (!await maybe(db().from("runs").select("id").eq("id", runId).maybeSingle())) throw new AppError(404, "NOT_FOUND", "Campaign not found.");
  const [group] = await toGroups(await must(db().from("campaigns").select(COLUMNS).eq("run_id", runId).order("created_at")) as unknown as Row[]);
  if (!group) throw new AppError(404, "NOT_FOUND", "This goal has no campaign yet.");
  return group;
}
