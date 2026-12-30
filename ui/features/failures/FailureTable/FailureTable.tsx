import { isMapUrl, REQUIRED_FIELDS, type RequiredField } from "@testabc/shared";
import Link from "next/link";
import { SourceLink } from "@/components/SourceLink/SourceLink";
import { day } from "@/lib/format/format";
import type { LeadRow } from "@/lib/types/types";

const NAMES: Record<RequiredField, string> = { phone: "Phone", email: "Email", address: "Address", district: "District", state: "State", pincode: "PIN code" };

/** Which of the three places had something about this company. */
function lookedIn(lead: LeadRow): [string, boolean][] {
  const isMap = lead.sources.some((source) => isMapUrl(source.source_url));
  const isWeb = lead.sources.some((source) => !source.data_sources && !isMapUrl(source.source_url));
  return [["List", lead.sources.some((source) => source.data_sources)], ["Map", isMap], ["Web", isWeb]];
}

export function FailureTable({ leads }: { leads: LeadRow[] }) {
  if (leads.length === 0) return <p className="muted">Nothing here. Every company in this place has all its details and a score.</p>;
  const gap = <span className="muted">missing</span>;
  return (
    <div className="scroll"><table>
      <thead><tr><th>Company</th><th>Missing</th><th>Found</th><th>Found in</th><th>Phone and email</th><th>Address</th><th>District, state, PIN</th><th>Website</th><th>From the list</th><th>Added</th></tr></thead>
      <tbody>{leads.map((lead) => (
        <tr key={lead.id}>
          <td className="wide"><Link href={`/leads/${lead.id}`}>{lead.name}</Link></td>
          <td>{lead.missing.length === 0 ? <span className="badge data_extracted">Score</span>
            : lead.missing.map((field) => <div key={field}><span className="badge incomplete">{NAMES[field]}</span></div>)}</td>
          <td className="line">{REQUIRED_FIELDS.length - lead.missing.length} of {REQUIRED_FIELDS.length}</td>
          <td className="line">{lookedIn(lead).map(([name, found]) => <div key={name} className={found ? undefined : "muted"}>{found ? "✓" : "–"} {name}</div>)}</td>
          <td>{lead.phone ?? gap}<div>{lead.email ?? gap}</div></td>
          <td className="wide">{lead.address ?? gap}</td>
          <td>{lead.district ?? gap}<div>{lead.state ?? gap}</div><div>{lead.pincode ?? gap}</div></td>
          <td>{lead.website ? <SourceLink url={lead.website} /> : "–"}</td>
          <td>{[...new Set(lead.sources.flatMap((source) => source.data_sources?.name ?? []))].join(", ") || "–"}</td>
          <td className="line">{day(lead.created_at)}</td>
        </tr>
      ))}</tbody>
    </table></div>
  );
}
