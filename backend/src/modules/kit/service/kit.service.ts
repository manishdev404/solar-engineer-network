import type { Kit } from "@testabc/shared";
import { audit, db, DbError, maybe, must } from "../../../core/db/db";
import { AppError } from "../../../core/errors/errors";

export interface GivenKit { items: string[]; postedAt: string | null }

export const readKit = async (): Promise<Kit> =>
  await maybe(db().from("joining_kit").select("items, delivery").maybeSingle()) ?? { items: [], delivery: 0 };

/** For the partners from now on. A kit that was given already stays as it was. */
export async function saveKit(kit: Kit, actor: string): Promise<void> {
  const before = await readKit();
  await maybe(db().from("joining_kit").upsert({ id: true, ...kit }));
  await audit(actor, "edit_kit", "joining_kit", null, { before, after: kit });
}

export async function kitOf(businessId: string): Promise<GivenKit | null> {
  const row = await maybe(db().from("kits_given").select("items, posted_at, members!inner(business_id)").eq("members.business_id", businessId).maybeSingle());
  return row && { items: row.items, postedAt: row.posted_at };
}

const REFUSALS = ["NO_KIT", "HAS_A_KIT", "OVER_PER_ENGINEER_LIMIT", "OVER_TOTAL_BUDGET"];

/** The names of what this member gets. Null when a limit or an earlier kit does not allow one: then we must not promise it. */
export async function giveKit(memberId: string): Promise<string[] | null> {
  const known = await maybe(db().from("kits_given").select("items").eq("member_id", memberId).maybeSingle());
  if (known) return known.items;
  try {
    return (await must(db().from("kits_given").insert({ member_id: memberId }).select("items").single())).items;
  } catch (error) {
    const reason = error instanceof DbError && REFUSALS.find((one) => error.message.startsWith(one));
    if (!reason) throw error;
    await audit("system", "kit_refused", "member", memberId, { reason });
    return null;
  }
}

export async function markPosted(businessId: string, actor: string): Promise<void> {
  const member = await maybe(db().from("members").select("id").eq("business_id", businessId).maybeSingle());
  const kit = member && await maybe(db().from("kits_given").update({ posted_at: new Date().toISOString() })
    .eq("member_id", member.id).is("posted_at", null).select("id").maybeSingle());
  if (!kit) throw new AppError(409, "NO_KIT_TO_POST", "There is no joining kit to post for this company. Reload the page.");
  await audit(actor, "post_kit", "business", businessId);
}

export const kitNames = async (): Promise<string[]> => (await readKit()).items.map(({ name }) => name);
