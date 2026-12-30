import { BRAND, type ChatMessage } from "@testabc/shared";
import { z } from "zod";
import { audit, db, maybe, must } from "../../../core/db/db";
import { AppError } from "../../../core/errors/errors";

const NEWEST = 200;
const MAX_PER_MINUTE = 10;

/** Who reads or writes: one member, or somebody of our team. */
export type Writer = { memberId: string } | { staffId: string };

interface Row {
  id: number; member_id: string | null; body: string; created_at: string;
  members: { display_name: string; district: string; opted_out_at: string | null } | null;
}

export async function memberOf(token: string | undefined): Promise<Writer> {
  const parsed = z.uuid().safeParse(token);
  const member = parsed.success
    ? await maybe(db().from("members").select("id").eq("chat_token", parsed.data).is("opted_out_at", null).maybeSingle())
    : null;
  if (!member) throw new AppError(404, "BAD_LINK", "This chat link is not valid.");
  return { memberId: member.id };
}

/** The newest messages, oldest first. Hidden ones and those of people who left are not in it. */
export async function readChat(reader: Writer): Promise<ChatMessage[]> {
  const rows = await must(db().from("chat_messages").select("id, member_id, body, created_at, members(display_name, district, opted_out_at)")
    .is("hidden_at", null).order("id", { ascending: false }).limit(NEWEST)) as unknown as Row[];
  return rows.filter((row) => !row.members?.opted_out_at).reverse().map((row) => ({
    id: row.id, author: row.members?.display_name ?? `${BRAND.name} team`, district: row.members?.district ?? null,
    team: row.member_id === null, mine: "memberId" in reader ? row.member_id === reader.memberId : row.member_id === null,
    body: row.body, at: row.created_at,
  }));
}

export async function writeChat(writer: Writer, body: string): Promise<void> {
  if ("memberId" in writer) {
    const lately = await must(db().from("chat_messages").select("id").eq("member_id", writer.memberId)
      .gt("created_at", new Date(Date.now() - 60_000).toISOString()).limit(MAX_PER_MINUTE));
    if (lately.length >= MAX_PER_MINUTE) throw new AppError(429, "TOO_FAST", "That was a lot of messages. Please wait a minute.");
  }
  await maybe(db().from("chat_messages").insert({
    body, ...("memberId" in writer ? { member_id: writer.memberId } : { staff_id: writer.staffId }),
  }));
}

/** The team takes a message out of the chat. The text is kept, so that the decision can be checked later. */
export async function hideMessage(id: number, actor: string): Promise<void> {
  const hidden = await maybe(db().from("chat_messages").update({ hidden_at: new Date().toISOString() })
    .eq("id", id).is("hidden_at", null).select("id").maybeSingle());
  if (hidden) await audit(actor, "hide_message", "chat", null, { messageId: id });
}
