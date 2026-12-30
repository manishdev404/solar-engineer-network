import { type LeadResponse, RESPONSE_LABELS } from "@testabc/shared";

interface Props { lead: { emailed_at: string | null; closed_at: string | null; opted_out_at: string | null; responded_at: string | null; response: LeadResponse | null; response_level: string | null } }

/** What the lead answered to our email. Nothing at all before the first email. */
export function ResponseBadge({ lead }: Props) {
  if (lead.response) {
    return <span className={`badge ${lead.response}`}>{RESPONSE_LABELS[lead.response]}{lead.response_level && ` · ${lead.response_level}`}</span>;
  }
  if (lead.responded_at) return <span className="badge running">Replied, not read yet</span>;
  return lead.emailed_at && !lead.closed_at && !lead.opted_out_at ? <span className="badge running">Pending, no reply yet</span> : null;
}
