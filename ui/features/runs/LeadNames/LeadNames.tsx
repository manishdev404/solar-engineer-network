import Link from "next/link";
import type { RunDetail } from "@/lib/types/types";

const SHOWN = 20;

export function LeadNames({ leads }: { leads: RunDetail["leads"] }) {
  return (
    <ul>
      {leads.slice(0, SHOWN).map((lead) => <li key={lead.id}><Link href={`/leads/${lead.id}`}>{lead.name}</Link>{lead.district && `, ${lead.district}`}</li>)}
      {leads.length > SHOWN && <li className="muted">and {leads.length - SHOWN} more</li>}
    </ul>
  );
}
