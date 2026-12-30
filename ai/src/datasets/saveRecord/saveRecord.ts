import type { ExtractedBusiness } from "@testabc/shared";
import { backend } from "../../core/backendClient/backendClient";
import type { Log } from "../../core/log/log";

/** created: a new company, so a new lead. merged: a company we know. partner: one that has joined us and has a new contract. */
export interface SaveCounts { created: number; merged: number; partner: number; possible_duplicate: number }
export const emptyCounts = (): SaveCounts => ({ created: 0, merged: 0, partner: 0, possible_duplicate: 0 });
export const totalOf = (counts: SaveCounts) => counts.created + counts.merged + counts.partner + counts.possible_duplicate;
export const describeCounts = (counts: SaveCounts) => `${counts.created} new companies, ${counts.merged} known already`
  + `${counts.partner ? `, ${counts.partner} new contracts of our partners` : ""}, ${counts.possible_duplicate} possible duplicates`;

/** Saves one business and says what became of it. The backend compares it with the companies we know, without AI. */
export async function saveRecord(options: {
  runId: string; record: ExtractedBusiness; dataSourceId: string | null; googlePlaceId: string | null;
  counts: SaveCounts; log: Log;
}): Promise<keyof SaveCounts> {
  const { runId, record, dataSourceId, googlePlaceId, counts, log } = options;
  const saved = await backend.saveLead({ runId, dataSourceId, googlePlaceId, business: record });
  counts[saved.outcome]++;
  if (saved.outcome === "partner") await log("ok", `${record.name} is already our partner. Its new contract was added, and no new lead was made`, { detail: { businessId: saved.businessId } });
  return saved.outcome;
}
