import { isMapUrl } from "@testabc/shared";
import Link from "next/link";
import type { ReactNode } from "react";
import { SourceLink } from "@/components/SourceLink/SourceLink";
import { TrustMeter } from "@/components/TrustMeter/TrustMeter";
import { day, label } from "@/lib/format/format";
import type { LeadRow } from "@/lib/types/types";
import { ResponseBadge } from "../ResponseBadge/ResponseBadge";
import { StageBadge } from "../StageBadge/StageBadge";
import styles from "./LeadTable.module.css";

/** Lists give this as extra text, for example "Cont. Person: Asha Rao". */
const contactOf = (lead: LeadRow) => /^cont(?:act|\.)?\s*person[^:\n]*:\s*(.+)$/im.exec(lead.metadata)?.[1] ?? null;
const factsOf = (lead: LeadRow) => lead.metadata.split("\n").filter(Boolean).length;
const listsOf = (lead: LeadRow) => [...new Set(lead.sources.flatMap((source) => source.data_sources?.name ?? []))];

/** Several facts share one cell, so that a whole company fits in one row without scrolling. */
const COLUMNS: { title: string; show: (lead: LeadRow) => ReactNode }[] = [
  { title: "Company", show: (lead) => <><Link href={`/leads/${lead.id}`}>{lead.name}</Link>{lead.is_test && <> <span className="badge test">TEST</span></>}
    <div className="muted">{contactOf(lead)}</div></> },
  { title: "Status", show: (lead) => <><StageBadge stage={lead.stage} /><div><ResponseBadge lead={lead} /></div>
    {lead.new_contracts > 0 && <span className="badge ok">{lead.new_contracts} new contract{lead.new_contracts === 1 ? "" : "s"}</span>}</> },
  { title: "Trust score", show: (lead) => <><TrustMeter score={lead.trust_score} /><div className="muted">{lead.needs_review ? lead.review_reasons.join(", ") : label(lead.latest_verdict)}</div></> },
  { title: "Contact", show: (lead) => <div className={styles.contact}>{lead.phone}<div>{lead.email}</div></div> },
  { title: "Place", show: (lead) => <><div className="line">{[lead.district, lead.state, lead.pincode].filter(Boolean).join(", ")}</div><div className={styles.address} title={lead.address ?? undefined}>{lead.address}</div></> },
  { title: "Contracts", show: (lead) => <>{lead.contract_count} {lead.latest_contract_on && <span className="muted">latest {day(lead.latest_contract_on)}</span>}<div className="muted">{listsOf(lead).join(", ")}</div></> },
  { title: "Website", show: (lead) => (lead.website ? <SourceLink url={lead.website} /> : "–") },
  { title: "More facts", show: (lead) => <>{factsOf(lead)}<div className="muted">{[lead.sources.some((one) => isMapUrl(one.source_url)) && "map", lead.website && "website"].filter(Boolean).join(", ")}</div></> },
  { title: "Updated", show: (lead) => <span className="line">{day(lead.updated_at)}</span> },
];

export function LeadTable({ leads }: { leads: LeadRow[] }) {
  if (leads.length === 0) return <p className="muted">No company matches. Change the filters, or add a list on the <Link href="/">Data extraction</Link> page.</p>;
  return (
    <div className="scroll"><table className={styles.table}>
      <thead><tr>{COLUMNS.map(({ title }) => <th key={title}>{title}</th>)}</tr></thead>
      <tbody>{leads.map((lead) => <tr key={lead.id}>{COLUMNS.map(({ title, show }) => <td key={title}>{show(lead)}</td>)}</tr>)}</tbody>
    </table></div>
  );
}
