import { missingFields, REQUIRED_FIELDS, type RequiredField } from "@testabc/shared";

const DATA_POINTS = 40;
const CHECK_POINTS = 60;
const POINTS_PER_FIELD = 5; // six required fields, the website and the GSTIN make 40
const POINTS_LOST_PER_CONFLICT = 10;

/**
 * The trust score, from 1 to 100: up to 40 points for complete data and up to 60 for passed checks.
 * Every lead gets one. An unknown check gives no points, because trust has to be shown.
 * `earned` is the weight of the passed checks out of 100.
 */
export function trustScore(
  lead: Record<RequiredField, string | null> & { website: string | null; gstin: string | null }, earned: number, conflicts: number,
): { trust: number; reason: string } {
  const extras = [lead.website, lead.gstin].filter(Boolean).length;
  const data = (REQUIRED_FIELDS.length - missingFields(lead).length + extras) * POINTS_PER_FIELD;
  const checks = Math.round((earned / 100) * CHECK_POINTS);
  const lost = conflicts * POINTS_LOST_PER_CONFLICT;
  const trust = Math.min(100, Math.max(1, data + checks - lost));
  return {
    trust,
    reason: `Trust score ${trust} of 100: ${data} of ${DATA_POINTS} for complete data, ${checks} of ${CHECK_POINTS} for passed checks${lost ? `, ${lost} lost because sources disagree` : ""}.`,
  };
}
