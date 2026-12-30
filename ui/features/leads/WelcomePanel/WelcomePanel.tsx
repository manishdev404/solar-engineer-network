"use client";
import Link from "next/link";
import { ErrorText } from "@/components/ErrorText/ErrorText";
import { api } from "@/lib/api/api";
import { day, when } from "@/lib/format/format";
import type { GivenKit } from "@/lib/types/types";
import { useAction } from "@/lib/useAction/useAction";

/** After a company has registered: the thank-you email, and the joining kit that a person has to post. */
export function WelcomePanel({ leadId, registeredAt, kit, onChange }: { leadId: string; registeredAt: string; kit: GivenKit | null; onChange: () => Promise<void> }) {
  const { busy, error, run } = useAction(`welcome:${leadId}`);
  return (
    <section className="card">
      <p><span className="badge ok">Registered {when(registeredAt)}</span> The company confirmed its details itself.
        It is on the <Link href="/leaderboard">leaderboard</Link> and in the <Link href="/chat">group chat</Link>.</p>
      <p><strong>Joining kit:</strong> {kit ? `${kit.items.join(", ")} · ${kit.postedAt ? `posted ${day(kit.postedAt)}` : "not posted yet"}`
        : "none. The budget is used up, or this member has one already."} <Link href="/kit">What is in the kit</Link></p>
      <div className="row">
        <button disabled={busy} onClick={() => void run(async () => { await api.welcomeEmail(leadId); await onChange(); })}>Write the welcome email again</button>
        {kit && !kit.postedAt && <button disabled={busy} onClick={() => void run(async () => { await api.kitPosted(leadId); await onChange(); })}>I have posted the kit</button>}
      </div>
      <ErrorText>{error}</ErrorText>
    </section>
  );
}
