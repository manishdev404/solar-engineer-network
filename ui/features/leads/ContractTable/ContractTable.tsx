"use client";
import { SourceLink } from "@/components/SourceLink/SourceLink";
import { day } from "@/lib/format/format";
import type { LeadDetail } from "@/lib/types/types";
import { useKept } from "@/lib/useKept/useKept";

const SHOWN = 10;

/** One company, any number of government contracts and list entries. The newest is first. */
export function ContractTable({ lead, contracts }: { lead: LeadDetail["lead"]; contracts: LeadDetail["contracts"] }) {
  const [all, setAll] = useKept(`open:contracts:${lead.id}`, false);
  const joined = lead.stage === "closed_success" && lead.closed_at ? Date.parse(lead.closed_at) : Infinity;
  return (
    <section className="card">
      <h2>Government contracts and lists ({contracts.length})</h2>
      {contracts.length === 0 ? <p className="muted">No government list that we read has this company yet.</p> : (
        <div className="scroll"><table>
          <thead><tr><th>Contract</th><th>Given by</th><th>Date and value</th><th>Details</th><th>Source</th></tr></thead>
          <tbody>{contracts.slice(0, all ? undefined : SHOWN).map((one) => (
            <tr key={one.id}>
              <td>{Date.parse(one.created_at) > joined && <div><span className="badge ok">New</span></div>}{one.number && <strong>{one.number}</strong>}{one.work && <div>{one.work}</div>}{!one.number && !one.work && "On this list"}
                {one.listed_name !== lead.name && <div className="muted">listed as {one.listed_name}</div>}</td>
              <td>{one.authority ?? one.data_sources?.name ?? "–"}{one.data_sources?.is_official && <div className="muted">official list</div>}</td>
              <td>{one.given_on ? day(one.given_on) : one.given_text ?? "no date"}{one.value && <div>{one.value}</div>}</td>
              <td className="wide">{one.details && <div className="message-text">{one.details}</div>}
                <details><summary>The entry as written</summary><p className="quote">{one.evidence_text}</p></details></td>
              <td><SourceLink url={one.source_url}>{one.data_sources?.name ?? "Open"}</SourceLink></td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
      {contracts.length > SHOWN && !all && <p><button onClick={() => setAll(true)}>Show all {contracts.length}</button></p>}
    </section>
  );
}
