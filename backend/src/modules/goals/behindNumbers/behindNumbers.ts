import { AUDIENCE_CLASSES, type AudienceClass, type GoalSources, missingFields, type RequiredField } from "@testabc/shared";
import { db, must } from "../../../core/db/db";
import { getRun } from "../../runs/service/runs.service";
import { divideAgain, dividePreview } from "../audience/audience";
import type { Who } from "../classify/classify";

const IDS_AT_ONCE = 100;
const COLUMNS = "id, name, phone, email, address, district, state, pincode, website, trust_score, latest_verdict, review_reasons";

interface Row extends Record<RequiredField, string | null> {
  id: string; name: string; website: string | null; trust_score: number | null; latest_verdict: string | null; review_reasons: string[];
}
export interface CompanyBehind extends Pick<Row, "id" | "name" | "district" | "state" | "website" | "trust_score" | "latest_verdict"> {
  group: AudienceClass;
  /** What is missing or has to be reviewed. Null when the name of the box says it all. */
  why: string | null;
}

function whyOf(group: AudienceClass, row: Row): string | null {
  if (group === "needs_review") return row.review_reasons.join(", ") || null;
  if (group !== "incomplete") return null;
  const missing = missingFields(row).map((field) => (field === "pincode" ? "PIN code" : field));
  return missing.length > 0 ? `Missing: ${missing.join(", ")}` : null;
}

async function companiesBehind(who: Who): Promise<CompanyBehind[]> {
  const groups = AUDIENCE_CLASSES.flatMap((group) => (who[group] ?? []).map((id) => ({ id, group })));
  const parts = Array.from({ length: Math.ceil(groups.length / IDS_AT_ONCE) }, (_, i) => groups.slice(i * IDS_AT_ONCE, (i + 1) * IDS_AT_ONCE).map(({ id }) => id));
  const rows = (await Promise.all(parts.map(async (ids) => await must(db().from("businesses").select(COLUMNS).in("id", ids)) as unknown as Row[]))).flat();
  const byId = new Map(rows.map((row) => [row.id, row]));
  return groups.flatMap(({ id, group }) => {
    const row = byId.get(id);
    if (!row) return [];
    const { name, district, state, website, trust_score, latest_verdict } = row;
    return [{ id, name, district, state, website, trust_score, latest_verdict, group, why: whyOf(group, row) }];
  });
}

/** The companies behind each number of a goal. An older goal kept only the numbers, so its companies are divided again as they are today. */
export async function behindGoal(runId: string): Promise<{ countedNow: boolean; companies: CompanyBehind[] }> {
  const run = await getRun(runId);
  const kept = (run.audience as { who?: Who } | null)?.who;
  return { countedNow: !kept, companies: await companiesBehind(kept ?? await divideAgain(runId)) };
}

/** The same for lists and maps that are chosen, before a goal is started. */
export async function behindPreview(sources: GoalSources): Promise<{ countedNow: boolean; companies: CompanyBehind[] }> {
  return { countedNow: false, companies: await companiesBehind(await dividePreview(sources)) };
}
