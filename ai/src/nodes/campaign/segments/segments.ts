import type { Extra } from "@testabc/shared";
import { z } from "zod";
import type { Lead } from "../../../core/lead/lead";

export const MAX_SEGMENTS = 3;
const LIMIT = 1000;
/** A bonus of Rs 20 would look like a joke, so a small rest of the budget is not offered as money. */
export const MIN_PAID = 100;

export const segmentsSchema = z.object({
  segments: z.array(z.object({
    name: z.string().min(1), reason: z.string().min(1), companies: z.array(z.number()),
    extras: z.array(z.object({ kind: z.enum(["training", "faster_payment", "referral_bonus"]), amount: z.number() })), offerReason: z.string().min(1),
  })).min(1),
  learningUsed: z.string().nullable(),
});
export type AiSegment = z.infer<typeof segmentsSchema>["segments"][number];
export interface Segment { name: string; reason: string; offerReason: string; extras: Extra[]; leads: Lead[] }

/** Paid extras must fit next to the kit. What does not fit is left out, so the database has nothing to refuse. */
export function fitExtras(extras: AiSegment["extras"], room: number): Extra[] {
  let left = Math.max(0, room);
  const seen = new Set<string>();
  return extras.flatMap(({ kind, amount }) => {
    // Being paid faster costs nothing extra.
    const whole = kind === "faster_payment" || amount < MIN_PAID ? 0 : Math.round(amount);
    if (seen.has(kind) || whole > left || (kind === "referral_bonus" && whole === 0)) return [];
    seen.add(kind);
    left -= whole;
    return [{ kind, amount: whole }];
  });
}

/** Models sometimes write the next fields into the last sentence. */
const withoutFields = (text: string): string => text.replace(/\s*\b(total|extras|learningUsed)\s*:[\s\S]*$/i, "").trim() || text;

/** What one engineer can get in paid extras, by both limits. */
export const roomForExtras = (kitCost: number, remaining: number, engineers: number): number =>
  Math.max(0, Math.min(LIMIT, Math.floor(remaining / Math.max(1, engineers))) - kitCost);

/** Puts every company in exactly one segment, whatever numbers the AI gave. The numbers start at 1. */
export function repairSegments(answer: AiSegment[], leads: Lead[], room: number): Segment[] {
  const used = new Set<number>();
  const segments = answer.slice(0, MAX_SEGMENTS).map(({ companies, name, reason, offerReason, extras }) => ({
    name: name.trim().slice(0, 120), reason: withoutFields(reason), offerReason: withoutFields(offerReason), extras: fitExtras(extras, room),
    leads: companies.flatMap((number) => {
      const lead = leads[number - 1];
      if (!lead || used.has(number)) return [];
      used.add(number);
      return [lead];
    }),
  })).filter((segment) => segment.leads.length > 0);
  const rest = leads.filter((_, i) => !used.has(i + 1));
  const largest = [...segments].sort((a, b) => b.leads.length - a.leads.length)[0];
  largest?.leads.push(...rest);
  return segments;
}

const SPLITS: { is: (lead: Lead) => boolean; yes: string; no: string }[] = [
  { is: ({ kind }) => kind === "contractor", yes: "Contractors", no: "Companies" },
  { is: ({ website }) => website !== null, yes: "With a website", no: "Without a website" },
];

/** When the AI sees only one group in several companies, code makes two by something it knows for sure. */
export function splitByCode(segment: Segment): Segment[] {
  const { leads } = segment;
  const place = leads[0]?.district ?? null;
  const split = [...SPLITS, { is: ({ district }: Lead) => district === place, yes: place ?? "No district", no: "Other districts" }]
    .find(({ is }) => leads.some(is) && !leads.every(is));
  const half = Math.ceil(leads.length / 2);
  const [first, second] = split ? [leads.filter(split.is), leads.filter((lead) => !split.is(lead))] : [leads.slice(0, half), leads.slice(half)];
  const names = split ? [split.yes, split.no] : ["Highest trust score", "Next in trust score"];
  const reason = "The companies are alike, so they were divided by a fact in our data.";
  return [{ ...segment, name: names[0]!, reason, leads: first }, { ...segment, name: names[1]!, reason, leads: second }];
}
