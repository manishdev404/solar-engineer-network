"use client";
import type { ReactNode } from "react";
import { SourceLink } from "@/components/SourceLink/SourceLink";
import { day } from "@/lib/format/format";
import type { LeadDetail } from "@/lib/types/types";
import { useKept } from "@/lib/useKept/useKept";
import { EditFacts } from "../EditFacts/EditFacts";
import { sourceOfValue } from "../sourceName/sourceName";
import styles from "./CompanyFacts.module.css";

const FACTS = [
  ["phone", "Phone"], ["email", "Email"], ["website", "Website"], ["gstin", "GSTIN"],
  ["district", "District"], ["state", "State"], ["pincode", "PIN code"], ["address", "Address"],
] as const;

/** Every main fact with the source it came from, or who corrected it. A missing one is shown as missing, never guessed. */
export function CompanyFacts({ detail: { lead, sources, edits }, reload }: { detail: LeadDetail; reload: () => Promise<void> }) {
  const [editing, setEditing] = useKept(`lead.editing:${lead.id}`, false);
  /** Only while the value is still the one they gave. */
  const editedBy = (field: keyof typeof edits) => {
    const edit = edits[field];
    if (!edit || JSON.stringify(edit.value) !== JSON.stringify(lead[field])) return null;
    return `${edit.by === "company" ? "confirmed by the company" : "edited by hand"}, ${day(edit.at)}`;
  };
  if (editing) return <section className="card"><h2>Edit company details</h2><EditFacts lead={lead} onDone={() => setEditing(false)} onSaved={reload} /></section>;
  const fact = (title: string, value: ReactNode, from: string | null) => (
    <div key={title}><dt>{title}</dt><dd>{value}{from && <span className={styles.from}> · {from}</span>}</dd></div>
  );
  return (
    <section className="card">
      <div className={styles.title}><h2>Company details</h2><button onClick={() => setEditing(true)}>Edit</button></div>
      <dl className={styles.facts}>
        {FACTS.map(([field, title]) => {
          const value = lead[field];
          if (!value) return fact(title, <span className="muted">not found</span>, null);
          const source = editedBy(field) ?? sourceOfValue(field, value, sources, lead.website);
          return fact(title, field === "website" ? <SourceLink url={value} /> : value, source);
        })}
        {lead.registered_state && fact("Registered in", lead.registered_state, editedBy("registered_state"))}
        {lead.services.length > 0 && fact("Services", lead.services.join(", "), editedBy("services"))}
      </dl>
    </section>
  );
}
