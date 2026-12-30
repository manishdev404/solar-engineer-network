"use client";
import { GROUP_LABELS, MEMBER_GROUPS, type MemberGroup, oneForEach, RESPONSE_LABELS, type LeadResponse, STEP_LABELS } from "@testabc/shared";
import Link from "next/link";
import { Badge } from "@/components/Badge/Badge";
import { ErrorText } from "@/components/ErrorText/ErrorText";
import { Numbers } from "@/components/Numbers/Numbers";
import { api } from "@/lib/api/api";
import { when } from "@/lib/format/format";
import type { Member, SegmentDetail } from "@/lib/types/types";
import { useAction } from "@/lib/useAction/useAction";
import { useKept } from "@/lib/useKept/useKept";
import { AddTester } from "../AddTester/AddTester";

/** What they wrote last, with the words that show it. */
function Answer({ member: { sent, response } }: { member: Member }) {
  const reply = sent.findLast((email) => email.direction === "in");
  const meaning = (reply?.response ?? response) as LeadResponse | null;
  if (!reply && !meaning) return <span className="muted">–</span>;
  return (
    <>
      {meaning ? <span className={`badge ${meaning}`}>{RESPONSE_LABELS[meaning]}</span> : <span className="muted">Not read yet</span>}
      {reply && <div className="muted">{reply.response_quote && `“${reply.response_quote}” · `}{reply.sent_at && when(reply.sent_at)}</div>}
    </>
  );
}

/** One row for each company, with where it stands. A press on a number shows only those. */
export function MemberPanel({ detail, refresh }: { detail: SegmentDetail; refresh: () => Promise<void> }) {
  const { campaign: { id, stage }, members } = detail;
  const [group, setGroup] = useKept<MemberGroup | "all">(`segment.group:${id}`, "all");
  const [, openConversation] = useKept(`segment.conversation:${id}`, "");
  const [, openPart] = useKept(`segment.tab:${id}`, "");
  const { busy, error, run } = useAction(`segment.remove:${id}`);
  const isDraft = ["choose", "write_rest", "review"].includes(stage);
  const real = members.filter(({ business }) => !business.is_test).length;
  // The conversation is on the test copy, and the data on the company. Here they are one row.
  const rows = oneForEach(members, ({ business }) => business).map((member) => ({ member, company: members.find(({ business }) => business.id === member.business.copy_of)?.business ?? member.business }));
  const shown = rows.filter(({ member }) => isDraft || group === "all" || member.group === group);
  return (
    <>
      {!isDraft && <Numbers items={[
        { key: "all", label: "All", value: rows.length, pressed: group === "all", onPress: () => setGroup("all") },
        ...MEMBER_GROUPS.map((one) => ({ key: one, label: GROUP_LABELS[one], value: rows.filter(({ member }) => member.group === one).length, pressed: group === one, onPress: () => setGroup(one) })),
      ]} />}
      {shown.length === 0 ? <p className="muted">Nobody is in this group.</p> : (
        <div className="scroll"><table>
          <thead><tr><th>Name</th><th>District</th><th>Verdict</th>{!isDraft && <><th>Status</th><th>Their answer</th><th>Next</th></>}<th /></tr></thead>
          <tbody>{shown.map(({ member, company }) => (
            <tr key={member.id}>
              <td><Link href={`/leads/${company.id}`}>{company.name}</Link> {company.is_test && <span className="badge test">TEST</span>}</td>
              <td>{company.district ?? "–"}</td><td>{company.is_test ? "–" : <Badge value={company.latest_verdict} />}</td>
              {!isDraft && <><td>{GROUP_LABELS[member.group]}</td><td><Answer member={member} /></td><td>{member.draft ? "Follow-up to check" : member.sent.length > 0 ? STEP_LABELS[member.step] : "–"}</td></>}
              <td>
                {isDraft && !member.business.is_test && real > 1 && <button disabled={busy} onClick={() => void run(async () => { await api.editSegment(id, { removeBusinessIds: [member.business.id] }); await refresh(); })}>Remove</button>}
                {member.sent.length > 0 && <button onClick={() => { openConversation(member.id); openPart("conversations"); }}>Open conversation</button>}
              </td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
      <ErrorText>{error}</ErrorText>
      {!["rejected", "ended"].includes(stage) && <AddTester detail={detail} refresh={refresh} />}
    </>
  );
}
