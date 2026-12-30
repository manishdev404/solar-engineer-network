import type { ExtractedBusiness } from "@testabc/shared";
import { SourceLink } from "@/components/SourceLink/SourceLink";

const COLUMNS = ["name", "phone", "email", "address", "district", "pincode", "gstin", "metadata", "evidenceText"] as const;

export function SampleRecords({ records }: { records: ExtractedBusiness[] }) {
  return (
    <div className="scroll"><table>
      <thead><tr><th>#</th>{COLUMNS.map((name) => <th key={name}>{name === "evidenceText" ? "text in the source" : name}</th>)}<th>source</th></tr></thead>
      <tbody>{records.map((record, i) => (
        <tr key={i}><td>{i + 1}</td>{COLUMNS.map((name) => <td key={name} className={name === "metadata" ? "message-text" : undefined}>{record[name] ?? "–"}</td>)}<td><SourceLink url={record.sourceUrl} /></td></tr>
      ))}</tbody>
    </table></div>
  );
}
