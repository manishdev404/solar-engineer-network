"use client";
import { GROUP_LABELS, NEXT_STEPS, STEP_LABELS } from "@testabc/shared";
import Link from "next/link";
import type { Member, SegmentDetail } from "@/lib/types/types";
import { useKept } from "@/lib/useKept/useKept";
import { AnswerForm } from "../AnswerForm/AnswerForm";
import { FollowUp } from "../FollowUp/FollowUp";
import { Timeline } from "../Timeline/Timeline";
import styles from "./ConversationView.module.css";

const stateOf = ({ draft, step, group }: Member) => (draft ? "Follow-up to check" : step === "closed" ? GROUP_LABELS[group] : STEP_LABELS[step]);
/** Those that need a person come first. */
const byNeed = (a: Member, b: Member) => NEXT_STEPS.indexOf(a.step) - NEXT_STEPS.indexOf(b.step) || a.business.name.localeCompare(b.business.name);

/** The companies of a sent segment on the left, and the whole email timeline of one of them on the right. */
export function ConversationView({ detail: { campaign, members, sendTo }, refresh }: { detail: SegmentDetail; refresh: () => Promise<void> }) {
  const [open, setOpen] = useKept(`segment.conversation:${campaign.id}`, "");
  const people = members.filter(({ business }) => business.is_test).sort(byNeed);
  const member = people.find(({ id }) => id === open) ?? people[0];
  if (!member) return <p className="muted">There is no conversation yet, because no email was sent to a test copy or a test entry.</p>;
  return (
    <div className={styles.view}>
      <ul className={styles.list} aria-label="Companies">
        {people.map((one) => (
          <li key={one.id}><button type="button" aria-pressed={one.id === member.id} onClick={() => setOpen(one.id)}>
            <strong>{one.business.name}</strong><span className={one.draft || one.step === "answer" ? styles.todo : "muted"}>{stateOf(one)}</span>
          </button></li>
        ))}
      </ul>
      <div>
        <div className={styles.head}>
          <h2>{member.business.name}</h2>
          <span><Link href={`/leads/${member.business.id}`}>Company page</Link>{member.link && <> · <a href={member.link} target="_blank" rel="noopener noreferrer">Their link</a></>}</span>
        </div>
        <Timeline emails={member.sent} refresh={refresh} />
        {campaign.stage === "sent" && <><FollowUp key={member.id} segmentId={campaign.id} member={member} sendTo={sendTo} refresh={refresh} />
          <AnswerForm key={`answer ${member.id}`} segmentId={campaign.id} member={member} refresh={refresh} /></>}
      </div>
    </div>
  );
}
