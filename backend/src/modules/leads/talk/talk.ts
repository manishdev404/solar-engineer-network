import { type ResponseFilter, type Stage, stageOf } from "@testabc/shared";
import { db, must } from "../../../core/db/db";

/** Everything about a lead that comes from its conversation, and not from its data. */
const FIELDS = ["email_step", "emailed_at", "closed_as", "closed_at", "opted_out_at", "responded_at", "response", "response_level"] as const;
type Lead = Parameters<typeof stageOf>[0];
/** The conversation with a real company. It is kept on its test copy, because the company itself is never contacted. */
export interface Talk extends Pick<Lead, "email_step" | "emailed_at" | "closed_as" | "opted_out_at" | "responded_at"> {
  id: string; copy_of: string; closed_at: string | null; response: string | null; response_level: string | null;
}

const talks = () => db().from("businesses").select(`id, copy_of, ${FIELDS.join(", ")}`).not("copy_of", "is", null).not("emailed_at", "is", null);

/** All conversations with real companies, also those that a campaign has started. */
export const allTalks = async (): Promise<Talk[]> => await must(talks()) as unknown as Talk[];
export const talkOf = async (companyId: string): Promise<Talk | null> => ((await must(talks().eq("copy_of", companyId))) as unknown as Talk[])[0] ?? null;

/** The company with its own data, at the step where its conversation stands. */
export function withTalk<T extends object>(company: T, talk: Talk | null | undefined): T & { talk_id: string | null } {
  return { ...company, ...(talk && Object.fromEntries(FIELDS.map((field) => [field, talk[field]]))), talk_id: talk?.id ?? null };
}

/** Its data no longer counts after the first email, so the missing fields play no part. */
const NO_DATA = { phone: null, email: null, address: null, district: null, state: null, pincode: null, latest_verdict: null, needs_review: false };

/** As a PostgREST filter: `own` holds for companies without a conversation, and the others are found by where that stands. */
export function clauseWithTalks(own: string, all: Talk[], stages: readonly Stage[], response?: ResponseFilter): string {
  if (all.length === 0) return own;
  const here = all.filter((talk) => stages.includes(stageOf({ ...NO_DATA, ...talk }))
    && (!response || (response === "waiting" ? !talk.responded_at && stageOf({ ...NO_DATA, ...talk }) === "email_sent" : talk.response === response)));
  const ids = (some: Talk[]) => some.map((talk) => talk.copy_of).join(",");
  return [`and(id.not.in.(${ids(all)}),or(${own}))`, ...(here.length > 0 ? [`id.in.(${ids(here)})`] : [])].join(",");
}
