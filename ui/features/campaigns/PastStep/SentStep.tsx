import { oneForEach } from "@testabc/shared";
import { KeptDetails } from "@/components/KeptDetails/KeptDetails";
import { Numbers } from "@/components/Numbers/Numbers";
import { when } from "@/lib/format/format";
import type { CampaignEmail, Member, SegmentDetail } from "@/lib/types/types";
import { EnglishText } from "@/features/leads/EnglishText/EnglishText";
import { isOnItsWay } from "../Timeline/Timeline";
import styles from "./SentStep.module.css";

type Outcome = "sent" | "waiting" | "failed" | "recorded" | "prepared" | "none";
const OUTCOMES: Record<Outcome, string> = {
  sent: "Sent", waiting: "On its way", failed: "Not sent, it failed", recorded: "Recorded as sent", prepared: "Prepared, not sent", none: "No email",
};

/** Somebody who was skipped can have emails from elsewhere, and those are not from this step. */
const firstEmail = ({ status, sent }: Member) => (["pending", "held"].includes(status) ? undefined : sent.find(({ direction }) => direction === "out"));

function outcomeOf(member: Member, email: CampaignEmail | undefined): Outcome {
  if (!email) return member.status === "held" ? "prepared" : "none";
  if (isOnItsWay(email)) return "waiting";
  // Without a delivery it never was in the queue, so we only know that it was written down.
  return email.delivery === "sent" || email.delivery === "failed" ? email.delivery : "recorded";
}

/** What happened when Send was pressed: the exact first email of each company, and if it left. */
export function SentStep({ detail: { members, history } }: { detail: SegmentDetail }) {
  // The email is on the test copy, and the name on the company. Here they are one row.
  const rows = oneForEach(members, ({ business }) => business).map((member) => {
    const email = firstEmail(member);
    const company = members.find(({ business }) => business.id === member.business.copy_of)?.business ?? member.business;
    return { id: member.id, name: company.name, email, outcome: outcomeOf(member, email) };
  });
  const presses = history.filter(({ action }) => action === "send_first");
  const first = presses.at(-1);
  const counts = (Object.keys(OUTCOMES) as Outcome[]).map((key) => ({ key, label: OUTCOMES[key], value: rows.filter(({ outcome }) => outcome === key).length }));
  return (
    <>
      <p>{first ? <><strong>Send was pressed</strong> on {when(first.created_at)}{presses.length > 1 && `, and again later for missing emails (${presses.length} times in all)`}.</> : "The time of sending is not known."}</p>
      <Numbers items={counts.filter(({ key, value }) => key === "sent" || value > 0)} />
      <p className="muted">Open a company to read the exact email it got. A test copy stands in for each real company.</p>
      <ul className={styles.list}>{rows.map(({ id, name, email, outcome }) => {
        const title = <><strong>{name}</strong> · {OUTCOMES[outcome]} {email?.sent_at && <span className="muted">{when(email.sent_at)}</span>}</>;
        return (
          <li key={id}>
            {email ? (
              <KeptDetails name={`sent.first:${id}`} title={title}>
                {email.delivery_error && <p className="muted">{email.delivery_error}</p>}
                <p><strong>{email.subject}</strong></p>
                <p className={styles.body} lang={email.language ?? undefined}>{email.body}</p>
                <EnglishText id={email.id} title="In English" text={email.english} />
              </KeptDetails>
            ) : title}
          </li>
        );
      })}</ul>
    </>
  );
}
