import { when } from "@/lib/format/format";
import type { SegmentDetail } from "@/lib/types/types";
import { MessagePanel } from "../MessagePanel/MessagePanel";
import { OfferPanel } from "../OfferPanel/OfferPanel";

const nothing = () => undefined;

/** True when a person changed the text between choosing and approving. */
function wasEdited(history: SegmentDetail["history"]): boolean {
  const choice = history.findIndex(({ action }) => action === "choose_version");
  // The newest entry comes first, so what is before the choice in the list came after it.
  return history.slice(0, Math.max(choice, 0)).some(({ action, detail: { after } }) => action === "edit" && typeof after === "object" && after !== null && "templates" in after);
}

/** What a person read and approved: the email, the offer and the companies. */
export function ApprovedStep({ detail }: { detail: SegmentDetail }) {
  const { campaign, versions, templates, members, history } = detail;
  const approval = history.find(({ action }) => action === "approved");
  const chosen = versions.find((one) => one.id === campaign.version_id);
  // Test entries only stand in for a company, so the approval is not about them.
  const companies = members.filter(({ business }) => !business.is_test);
  return (
    <>
      <p>{approval ? <><strong>Approved</strong> on {when(approval.created_at)}.</> : "The time of the approval is not known."}
        {chosen && ` The email is version ${chosen.number}${wasEdited(history) ? ", and its text was changed by hand before the approval" : ""}.`}</p>
      <h2>Email</h2>
      {templates.length > 0 ? <MessagePanel detail={detail} templates={templates} locked onEdit={nothing} /> : <p className="muted">There is no email.</p>}
      <h2>Offer</h2>
      <OfferPanel detail={detail} extras={undefined} locked onEdit={nothing} />
      <h2>Companies ({companies.length})</h2>
      <div className="scroll"><table>
        <thead><tr><th>Name</th><th>District</th></tr></thead>
        <tbody>{companies.map(({ id, business }) => <tr key={id}><td>{business.name}</td><td>{business.district ?? "–"}</td></tr>)}</tbody>
      </table></div>
    </>
  );
}
