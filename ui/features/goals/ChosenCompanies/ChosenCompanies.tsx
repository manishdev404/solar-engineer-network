import Link from "next/link";
import { Badge } from "@/components/Badge/Badge";
import { SourceLink } from "@/components/SourceLink/SourceLink";
import { TrustMeter } from "@/components/TrustMeter/TrustMeter";
import type { RunDetail } from "@/lib/types/types";

/** The companies that code has chosen for a goal, the best first. */
export function ChosenCompanies({ run, leads }: Pick<RunDetail, "run" | "leads">) {
  const chosen = leads.filter((lead) => lead.rank !== null);
  if (chosen.length === 0) return null;
  return (
    <div className="scroll"><table>
      <thead><tr><th>#</th><th>Company</th><th>Place</th><th>Trust score</th><th>Verdict</th><th>Website</th><th>From</th></tr></thead>
      <tbody>{chosen.map((lead) => (
        <tr key={lead.id}>
          <td>{lead.rank}</td><td><Link href={`/leads/${lead.id}`}>{lead.name}</Link></td><td>{[lead.district, lead.state].filter(Boolean).join(", ") || "–"}</td>
          <td><TrustMeter score={lead.trust_score} /></td><td><Badge value={lead.latest_verdict} /></td>
          <td>{lead.website ? <SourceLink url={lead.website} /> : "–"}</td>
          <td>{Date.parse(lead.created_at) < Date.parse(run.created_at) ? "our database" : <strong>found now</strong>}</td>
        </tr>
      ))}</tbody>
    </table></div>
  );
}
