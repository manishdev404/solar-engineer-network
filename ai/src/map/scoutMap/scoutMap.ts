import { type Plan, searchedDistricts, type StateName } from "@testabc/shared";
import type { Log } from "../../core/log/log";
import { CostLimitError } from "../../core/model/model";
import { messageOf } from "../../core/util/util";
import { emptyCounts, saveRecord, type SaveCounts, totalOf } from "../../datasets/saveRecord/saveRecord";
import { openMap } from "../../tools/overture/openMap/openMap";
import { contactsOf, solarFirms } from "../solarFirms/solarFirms";

/** New solar companies of the goal's place, from the open map. The named districts come first, then the ones with the most contact details. */
export async function scoutMap(plan: Plan & { state: StateName }, runId: string, log: Log, wanted: number): Promise<number> {
  const map = await openMap(plan.state, log);
  const isNamed = (district: string | null) => Number(district !== null && plan.districts.includes(district));
  const counts: SaveCounts = emptyCounts();
  let inDistrict = 0;
  try {
    const firms = solarFirms(await map.solar(), plan.state, searchedDistricts(plan)).filter(({ place, record }) => record.district !== null && contactsOf(place) > 0)
      .sort((a, b) => isNamed(b.record.district) - isNamed(a.record.district));
    inDistrict = firms.length;
    for (const { record } of firms) {
      if (counts.created >= wanted) break;
      try {
        await saveRecord({ runId, record, dataSourceId: null, googlePlaceId: null, counts, log });
      } catch (error) {
        if (error instanceof CostLimitError) throw error;
        await log("failed", `Could not save "${record.name}"`, { detail: { error: messageOf(error) } });
      }
    }
  } finally {
    map.close();
  }
  await log("ok", `Map: ${inDistrict} solar companies in ${plan.districts.join(", ") || plan.state}; ${counts.created} new, ${totalOf(counts) - counts.created} known already`, { tool: "overture" });
  return counts.created;
}
