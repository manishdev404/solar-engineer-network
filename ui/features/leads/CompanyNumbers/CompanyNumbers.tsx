import type { ReactNode } from "react";
import { groupFacts } from "@testabc/shared";
import { day, label } from "@/lib/format/format";
import type { LeadDetail } from "@/lib/types/types";
import styles from "./CompanyNumbers.module.css";

/** The most important numbers of the company in one line. "–" means that no source said it. */
export function CompanyNumbers({ detail: { lead, contracts, sources } }: { detail: LeadDetail }) {
  const facts = [...groupFacts(lead.metadata).values()].flat();
  const known = (...labels: string[]) => facts.find((fact) => labels.includes(fact.label))?.value ?? "–";
  const fields = [lead.phone, lead.email, lead.address, lead.district, lead.state, lead.pincode, lead.website, lead.gstin, lead.services[0]].filter(Boolean);
  const givenBy = new Set(contracts.map((one) => one.authority ?? one.data_sources?.name).filter(Boolean));
  const tiles: [string, ReactNode, string?][] = [
    ["Trust score", <>{lead.trust_score ?? "–"}<small>of 100, {label(lead.latest_verdict ?? "not_scored")}</small></>],
    ["Contracts and lists", lead.contract_count, lead.latest_contract_on ? `latest ${day(lead.latest_contract_on)}` : undefined],
    ["Departments", givenBy.size, [...givenBy].slice(0, 2).join(", ")],
    ["Company size", known("Company size", "Employees")],
    ["Founded", known("Founded", "Years in business")],
    ["Installed", known("Capacity installed", "Capacity")],
    ["Projects", known("Projects completed", "Customers served")],
    ["Facts known", facts.length + fields.length, `from ${sources.length} source${sources.length === 1 ? "" : "s"}`],
  ];
  return <dl className={styles.numbers}>{tiles.map(([name, value, note]) => <div key={name}><dt>{name}</dt><dd>{value}{note && <small>{note}</small>}</dd></div>)}</dl>;
}
