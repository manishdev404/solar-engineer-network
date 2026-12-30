import { z } from "zod";
import { db, maybe, must } from "../../../core/db/db";
import { AppError } from "../../../core/errors/errors";
import { checkOpen, findInvite, type Invite } from "../../campaigns/invites/invites";
import { kitNames } from "../../kit/service/kit.service";
import { followMerges } from "../../leads/matching/matching";
import type { Language } from "@testabc/shared";

const BAD_LINK = new AppError(404, "BAD_LINK", "This link is not valid.");

/** The registration behind a private link. The link comes from a campaign, or from the page of a company. */
export async function findRegistration(token: string | undefined) {
  const parsed = z.uuid().safeParse(token);
  if (!parsed.success) throw BAD_LINK;
  const byToken = () => maybe(db().from("registrations").select("token, business_id, language, registered_at").eq("token", parsed.data).maybeSingle());
  const invite = await findInvite(parsed.data);
  const row = invite ? await registrationFor(invite) : await byToken();
  if (!row) throw BAD_LINK;
  const company = await must(db().from("businesses").select("*").eq("id", await followMerges(row.business_id)).single());
  return { token: row.token as string, language: row.language as Language, registered: Boolean(row.registered_at), company, invite };
}

/** A campaign link belongs to one company too, so it leads to the one registration of that company. */
async function registrationFor(invite: Invite) {
  const { language } = await must(db().from("businesses").select("language").eq("id", invite.business_id).single());
  await maybe(db().from("registrations").upsert({ business_id: invite.business_id, language: language ?? "en" }, { onConflict: "business_id", ignoreDuplicates: true }));
  return must(db().from("registrations").select("token, business_id, language, registered_at").eq("business_id", invite.business_id).single());
}

/** Opted out comes first: such a company must not read about an offer again. */
export async function findOpenRegistration(token: string | undefined) {
  const found = await findRegistration(token);
  if (found.company.opted_out_at || found.invite?.status === "opted_out") throw new AppError(410, "OPTED_OUT", "You have opted out.");
  if (found.invite && !found.registered) checkOpen(found.invite);
  return found;
}

export interface Offer { angle: string; gifts: string[]; extras: { kind: string; amount: number }[] }

/** What the page shows about the offer. The kit is named by its items, and never with what it costs. */
export async function offerOf({ campaigns: { angle, rewards } }: Invite): Promise<Offer> {
  const hasKit = rewards.some(({ kind }) => kind === "joining_kit");
  return { angle, gifts: hasKit ? await kitNames() : [], extras: rewards.filter(({ kind }) => kind !== "joining_kit") };
}
